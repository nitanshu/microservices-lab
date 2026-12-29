#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
KAFKA_HOME="${KAFKA_HOME:-/home/nitanshu/kafka}"
LOG_DIR="$ROOT_DIR/.logs"

RUN_SEED=false
START_KAFKA=true
START_UI=true

ORDER_API_PORT=3000
NOTIFICATION_PORT=3001
INVENTORY_PORT=3002
KAFKA_PORT=9092
UI_PORT=5173

STARTED_PIDS=()
STARTED_NAMES=()
CLEANING_UP=0

# Ensure rbenv shims are available even in non-interactive shells
if [[ -d "$HOME/.rbenv/shims" && ":$PATH:" != *":$HOME/.rbenv/shims:"* ]]; then
  export PATH="$HOME/.rbenv/shims:$PATH"
fi

usage() {
  cat <<EOF
Usage: ./start.sh [options]

Starts all microservices-lab services on their respective ports and stops them
cleanly when you press Ctrl+C.

Services & Ports:
  order_api             http://localhost:${ORDER_API_PORT}   (+ Karafka consumer)
  notification_service  http://localhost:${NOTIFICATION_PORT}   (+ Karafka consumer & Sidekiq)
  inventory_service     http://localhost:${INVENTORY_PORT}   (+ Karafka consumer)
  Apache Kafka (KRaft)  localhost:${KAFKA_PORT}          (topics: orders, inventory)
  storefront_ui         http://localhost:${UI_PORT}

Options:
  --seed      Run idempotent db:seed for all 3 Rails services before starting
  --no-kafka  Skip Kafka, Karafka consumers, and Sidekiq (HTTP APIs + UI only)
  --no-ui     Skip starting storefront_ui (React + TypeScript SPA)
  -h, --help  Show this help message and exit

Environment overrides:
  KAFKA_HOME  Path to Kafka installation (default: /home/nitanshu/kafka)

Logs:
  Written to ${LOG_DIR}/<service>.log
  Tail all logs with: tail -f .logs/*.log
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --seed)
      RUN_SEED=true
      shift
      ;;
    --no-kafka)
      START_KAFKA=false
      shift
      ;;
    --no-ui)
      START_UI=false
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

log() {
  printf '[start.sh] %s\n' "$*"
}

warn() {
  printf '[start.sh][warn] %s\n' "$*" >&2
}

err() {
  printf '[start.sh][error] %s\n' "$*" >&2
}

port_in_use() {
  local port="$1"
  if command -v ss >/dev/null 2>&1; then
    ss -tlnH 2>/dev/null | awk '{print $4}' | grep -Eq "(:|\])${port}$"
  elif command -v lsof >/dev/null 2>&1; then
    lsof -iTCP:"$port" -sTCP:LISTEN -P -n >/dev/null 2>&1
  else
    return 1
  fi
}

cleanup() {
  if [[ "$CLEANING_UP" -eq 1 ]]; then
    return
  fi
  CLEANING_UP=1

  if [[ "${#STARTED_PIDS[@]}" -eq 0 ]]; then
    return
  fi

  printf '\n'
  log "Stopping ${#STARTED_PIDS[@]} started process(es)..."

  for i in "${!STARTED_PIDS[@]}"; do
    local pid="${STARTED_PIDS[$i]}"
    local name="${STARTED_NAMES[$i]}"
    if kill -0 "$pid" 2>/dev/null; then
      log "Stopping ${name} (pid ${pid})"
      kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
    fi
  done

  local deadline=$((SECONDS + 5))
  while [[ "$SECONDS" -lt "$deadline" ]]; do
    local any_alive=0
    for pid in "${STARTED_PIDS[@]}"; do
      if kill -0 "$pid" 2>/dev/null; then
        any_alive=1
        break
      fi
    done
    if [[ "$any_alive" -eq 0 ]]; then
      break
    fi
    sleep 0.25
  done

  for i in "${!STARTED_PIDS[@]}"; do
    local pid="${STARTED_PIDS[$i]}"
    local name="${STARTED_NAMES[$i]}"
    if kill -0 "$pid" 2>/dev/null; then
      warn "Force killing ${name} (pid ${pid})"
      kill -KILL -- "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true
    fi
  done

  log "All started services stopped."
}

trap cleanup INT TERM EXIT

start_service() {
  local name="$1"
  local workdir="$2"
  shift 2

  local log_file="$LOG_DIR/${name}.log"
  : > "$log_file"

  if command -v setsid >/dev/null 2>&1; then
    (cd "$workdir" && exec setsid "$@") >>"$log_file" 2>&1 &
  else
    (cd "$workdir" && exec "$@") >>"$log_file" 2>&1 &
  fi

  local pid=$!
  STARTED_PIDS+=("$pid")
  STARTED_NAMES+=("$name")
  log "Started ${name} (pid ${pid}) -> .logs/${name}.log"
}

wait_for_port() {
  local name="$1"
  local port="$2"
  local timeout="$3"
  local deadline=$((SECONDS + timeout))

  while [[ "$SECONDS" -lt "$deadline" ]]; do
    if port_in_use "$port"; then
      return 0
    fi
    sleep 0.5
  done

  warn "Timed out waiting for ${name} on port ${port} (check .logs/${name}.log)"
  return 1
}

wait_for_http() {
  local name="$1"
  local url="$2"
  local timeout="$3"
  local deadline=$((SECONDS + timeout))

  if ! command -v curl >/dev/null 2>&1; then
    return 0
  fi

  while [[ "$SECONDS" -lt "$deadline" ]]; do
    if curl -fsS --max-time 2 "$url" >/dev/null 2>&1; then
      return 0
    fi
    sleep 0.5
  done

  warn "Timed out waiting for ${name} at ${url} (check .logs/${name}.log)"
  return 1
}

start_kafka_if_needed() {
  if port_in_use "$KAFKA_PORT"; then
    log "Kafka already listening on port ${KAFKA_PORT} — reusing existing broker."
    return 0
  fi

  local kafka_start="$KAFKA_HOME/bin/kafka-server-start.sh"
  local kafka_storage="$KAFKA_HOME/bin/kafka-storage.sh"
  local kafka_topics="$KAFKA_HOME/bin/kafka-topics.sh"
  local server_props="$KAFKA_HOME/config/server.properties"

  if [[ ! -x "$kafka_start" || ! -f "$server_props" ]]; then
    err "Kafka not found at KAFKA_HOME=${KAFKA_HOME}. Set KAFKA_HOME or pass --no-kafka."
    exit 1
  fi

  local kafka_data_dir
  kafka_data_dir="$(grep -E '^log\.dirs=' "$server_props" | head -n 1 | cut -d'=' -f2- | cut -d',' -f1)"
  if [[ -n "$kafka_data_dir" && ! -f "$kafka_data_dir/meta.properties" ]]; then
    log "Formatting Kafka KRaft storage at ${kafka_data_dir}..."
    local cluster_id
    cluster_id="$("$kafka_storage" random-uuid)"
    "$kafka_storage" format --standalone -t "$cluster_id" -c "$server_props"
  fi

  start_service "kafka" "$KAFKA_HOME" "$kafka_start" "$server_props"

  if wait_for_port "kafka" "$KAFKA_PORT" 30; then
    log "Ensuring Kafka topics exist (orders, inventory)..."
    for topic in orders inventory; do
      "$kafka_topics" --create --if-not-exists \
        --topic "$topic" \
        --bootstrap-server "localhost:${KAFKA_PORT}" \
        --partitions 3 \
        --replication-factor 1 >>"$LOG_DIR/kafka.log" 2>&1 || \
        warn "Could not verify/create Kafka topic '${topic}' (check .logs/kafka.log)"
    done
  fi
}

clear_stale_pid() {
  local service_dir="$1"
  local pid_file="$service_dir/tmp/pids/server.pid"
  if [[ -f "$pid_file" ]]; then
    rm -f "$pid_file"
  fi
}

mkdir -p "$LOG_DIR"

# Prerequisite checks
if command -v pg_isready >/dev/null 2>&1; then
  if ! pg_isready >/dev/null 2>&1; then
    err "PostgreSQL is not accepting connections. Start PostgreSQL and retry."
    exit 1
  fi
else
  warn "pg_isready not found; skipping PostgreSQL readiness check."
fi

if [[ "$START_KAFKA" == true ]]; then
  if command -v redis-cli >/dev/null 2>&1; then
    if [[ "$(redis-cli ping 2>/dev/null || true)" != "PONG" ]]; then
      err "Redis is not responding to PING. Start Redis or pass --no-kafka."
      exit 1
    fi
  else
    warn "redis-cli not found; skipping Redis readiness check."
  fi
fi

# Optional idempotent seeding
if [[ "$RUN_SEED" == true ]]; then
  log "Seeding databases (order_api, inventory_service, notification_service)..."
  for svc in order_api inventory_service notification_service; do
    log "  Seeding ${svc}..."
    (cd "$ROOT_DIR/$svc" && bundle exec rails db:seed)
  done
fi

# 1. Apache Kafka (KRaft)
if [[ "$START_KAFKA" == true ]]; then
  start_kafka_if_needed
else
  log "Skipping Kafka, Karafka consumers, and Sidekiq (--no-kafka)."
fi

# 2. Rails HTTP API servers
if port_in_use "$ORDER_API_PORT"; then
  log "order_api already listening on port ${ORDER_API_PORT} — skipping start."
else
  clear_stale_pid "$ROOT_DIR/order_api"
  start_service "order_api" "$ROOT_DIR/order_api" \
    bundle exec rails server -p "$ORDER_API_PORT" -b 127.0.0.1
fi

if port_in_use "$NOTIFICATION_PORT"; then
  log "notification_service already listening on port ${NOTIFICATION_PORT} — skipping start."
else
  clear_stale_pid "$ROOT_DIR/notification_service"
  start_service "notification_service" "$ROOT_DIR/notification_service" \
    bundle exec rails server -p "$NOTIFICATION_PORT" -b 127.0.0.1
fi

if port_in_use "$INVENTORY_PORT"; then
  log "inventory_service already listening on port ${INVENTORY_PORT} — skipping start."
else
  clear_stale_pid "$ROOT_DIR/inventory_service"
  start_service "inventory_service" "$ROOT_DIR/inventory_service" \
    bundle exec rails server -p "$INVENTORY_PORT" -b 127.0.0.1
fi

# 3. Karafka consumers & Sidekiq worker
if [[ "$START_KAFKA" == true ]]; then
  start_service "order_api_karafka" "$ROOT_DIR/order_api" \
    bundle exec karafka server
  start_service "inventory_service_karafka" "$ROOT_DIR/inventory_service" \
    bundle exec karafka server
  start_service "notification_service_karafka" "$ROOT_DIR/notification_service" \
    bundle exec karafka server
  start_service "notification_service_sidekiq" "$ROOT_DIR/notification_service" \
    bundle exec sidekiq -C config/sidekiq.yml
fi

# 4. React + TypeScript Storefront UI
if [[ "$START_UI" == true ]]; then
  if port_in_use "$UI_PORT"; then
    log "storefront_ui already listening on port ${UI_PORT} — skipping start."
  else
    if [[ ! -d "$ROOT_DIR/storefront_ui/node_modules" ]]; then
      log "Installing storefront_ui dependencies (npm install)..."
      (cd "$ROOT_DIR/storefront_ui" && npm install)
    fi
    start_service "storefront_ui" "$ROOT_DIR/storefront_ui" \
      npm run dev -- --port "$UI_PORT"
  fi
else
  log "Skipping storefront_ui (--no-ui)."
fi

# 5. Wait for HTTP readiness
log "Waiting for HTTP services to become ready..."
wait_for_http "order_api" "http://127.0.0.1:${ORDER_API_PORT}/up" 30 || true
wait_for_http "notification_service" "http://127.0.0.1:${NOTIFICATION_PORT}/up" 30 || true
wait_for_http "inventory_service" "http://127.0.0.1:${INVENTORY_PORT}/up" 30 || true
if [[ "$START_UI" == true ]]; then
  wait_for_http "storefront_ui" "http://127.0.0.1:${UI_PORT}" 20 || true
fi

printf '\n=================================================================\n'
printf ' Microservices Lab is running!\n'
printf '=================================================================\n'
printf '  order_api             : http://localhost:%s/up\n' "$ORDER_API_PORT"
printf '  notification_service  : http://localhost:%s/up\n' "$NOTIFICATION_PORT"
printf '  inventory_service     : http://localhost:%s/up\n' "$INVENTORY_PORT"
if [[ "$START_UI" == true ]]; then
  printf '  storefront_ui         : http://localhost:%s\n' "$UI_PORT"
fi
if [[ "$START_KAFKA" == true ]]; then
  printf '  Kafka broker          : localhost:%s (orders, inventory)\n' "$KAFKA_PORT"
fi
printf '\nStarted processes (%d):\n' "${#STARTED_PIDS[@]}"
for i in "${!STARTED_PIDS[@]}"; do
  printf '  %-30s pid=%-7s .logs/%s.log\n' \
    "${STARTED_NAMES[$i]}" "${STARTED_PIDS[$i]}" "${STARTED_NAMES[$i]}"
done
printf '\nTail all logs : tail -f .logs/*.log\n'
printf 'Stop all      : Press Ctrl+C\n'
printf '=================================================================\n\n'

if [[ "${#STARTED_PIDS[@]}" -eq 0 ]]; then
  log "All services were already running externally; nothing new to supervise."
  exit 0
fi

wait
