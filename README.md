# Microservices Lab

An event-driven Ruby on Rails 8.1 microservices workspace demonstrating order processing, inventory reservation, and asynchronous notifications using **PostgreSQL**, **Redis + Sidekiq**, **HS256 JWT authentication**, and **Apache Kafka + Karafka**.

---

## Services Overview

| Service | Port | Database | Redis DB | Responsibility |
| --- | --- | --- | --- | --- |
| [`order_api`](file:///home/nitanshu/workspace/microservices-lab/order_api) | `3000` | `order_api_*` | `/0` | Customer & JWT auth, order creation, publishes `order.created`, `order.succeeded`, `order.failed`; consumes `inventory` |
| [`inventory_service`](file:///home/nitanshu/workspace/microservices-lab/inventory_service) | `3002` | `inventory_service_*` | — | Manages `InventoryItem` & `InventoryReservation`; consumes `order.created`, reserves stock, publishes `inventory.reserved` / `inventory.out_of_stock` |
| [`notification_service`](file:///home/nitanshu/workspace/microservices-lab/notification_service) | `3001` | `notification_service_*` | `/1` | Consumes `order.succeeded` & `order.failed`, stores idempotent `Notification` rows, delivers emails via Sidekiq + `letter_opener` |
| [`storefront_ui`](file:///home/nitanshu/workspace/microservices-lab/storefront_ui) | `5173` | — | — | React + TypeScript + Vite SPA e-commerce storefront with live 5-stage Kafka event-flow tracker & system monitor |

---

## Tech Stack & Tools

- **Framework:** Ruby on Rails 8.1.4 (API-only) on Ruby 3.4
- **Database:** PostgreSQL (one isolated database per service)
- **Messaging / Streaming:** Apache Kafka 4.4.0 (native KRaft, `localhost:9092`) + `karafka` (`2.6.1`) / `waterdrop`
- **Background Jobs:** Redis + Sidekiq (`8.1`)
- **Authentication:** `jwt` (HS256) — separate `JWT_SECRET` for external customers and `INTERNAL_JWT_SECRET` for service-to-service HTTP calls
- **Email Preview:** ActionMailer + `letter_opener`
- **Testing & Quality:** RSpec (`rspec-rails`), RuboCop (`rubocop-rails-omakase`), Brakeman, `bundler-audit`

---

## Architecture & Event Flow

### Evolution: Before Kafka vs. After Kafka
1. **Before Kafka (Phase 1 — HTTP + Internal JWT):** `order_api` enqueued `OrderNotificationWorker`, which called `notification_service` (`POST /notifications`) over HTTP with a short-lived HS256 `InternalJwt`. Both services also expose `GET /internal/ping` for two-way JWT verification.
2. **After Kafka (Phase 2 — Current Event-Driven Flow):** Services communicate asynchronously through two Kafka topics (`orders` and `inventory`, 3 partitions each), keyed by `order_number` so events for the same order stay in order:
   - **Happy Path:** `order.created` (`orders`) -> `inventory.reserved` (`inventory`) -> `order_api` marks `"confirmed"` & emits `order.succeeded` (`orders`) -> `notification_service` sends `"Order Placed Successfully"`.
   - **Failure Path:** `order.created` (`orders`) -> `inventory.out_of_stock` (`inventory`) -> `order_api` marks `"cancelled_out_of_stock"` & emits `order.failed` (`orders`) -> `notification_service` sends `"Order Cancelled - Out of Stock"`.

See [ARCHITECTURE.md](file:///home/nitanshu/workspace/microservices-lab/ARCHITECTURE.md) for the full Phase 1 and Phase 2 Mermaid diagrams and flowcharts.

### Key Reliability Patterns
- **Idempotency:**
  - `inventory_service`: `ReserveStockService` uses `with_lock`, sorted SKUs (deadlock prevention), and a unique `[:order_number, :sku]` index on `inventory_reservations`.
  - `order_api`: `InventoryConsumer` only transitions orders currently in `"pending_inventory"`.
  - `notification_service`: `OrdersConsumer` enforces a deterministic `idempotency_key` (`"order_api:#{event_type}:#{order_number}:email"`) with a unique DB index and `ActiveRecord::RecordNotUnique` handling.
- **Non-blocking Order Creation:** `Order#publish_order_created_event` rescues `StandardError` and logs it if Kafka is unavailable.

---

## Local Setup & Prerequisites

### 1. Start Backing Services
Ensure PostgreSQL, Redis, and Apache Kafka 4.4.0 (`localhost:9092`) are running:

```bash
pg_isready
redis-cli ping   # Expected: PONG
```

If Kafka's `/tmp/kraft-combined-logs` was cleared on reboot, format and start Kafka from `/home/nitanshu/kafka`:

```bash
cd /home/nitanshu/kafka
KAFKA_CLUSTER_ID="$(bin/kafka-storage.sh random-uuid)"
bin/kafka-storage.sh format --standalone -t "$KAFKA_CLUSTER_ID" -c config/server.properties
bin/kafka-server-start.sh config/server.properties
```

Create the `orders` and `inventory` topics (3 partitions, replication factor 1):

```bash
cd /home/nitanshu/kafka
bin/kafka-topics.sh --create --topic orders --bootstrap-server localhost:9092 --partitions 3 --replication-factor 1
bin/kafka-topics.sh --create --topic inventory --bootstrap-server localhost:9092 --partitions 3 --replication-factor 1
```

### 2. Environment Variables
Each service includes `.env.example` and `.env.development`:
- `order_api`: `PORT=3000`, `JWT_SECRET`, `INTERNAL_JWT_SECRET`, `NOTIFICATION_SERVICE_URL=http://localhost:3001`, `REDIS_URL=redis://localhost:6379/0`, `KAFKA_BROKERS=localhost:9092`, `KAFKA_CLIENT_ID=order_api`
- `inventory_service`: `PORT=3002`, `KAFKA_BROKERS=localhost:9092`, `KAFKA_CLIENT_ID=inventory_service`
- `notification_service`: `PORT=3001`, `INTERNAL_JWT_SECRET`, `ORDER_API_URL=http://localhost:3000`, `REDIS_URL=redis://localhost:6379/1`, `KAFKA_BROKERS=localhost:9092`, `KAFKA_CLIENT_ID=notification_service`

*(Note: `INTERNAL_JWT_SECRET` must match between `order_api` and `notification_service`.)*

### 3. Install Dependencies, Prepare Databases & Seed
```bash
for svc in order_api inventory_service notification_service; do
  (cd "$svc" && bundle install && bundle exec rails db:prepare && bundle exec rails db:seed)
done
```

---

## Running the Services

### Quick Start (All Services)
Use [start.sh](file:///home/nitanshu/workspace/microservices-lab/start.sh) to launch Kafka, all 3 Rails APIs, Karafka consumers, Sidekiq, and `storefront_ui` in a single command (press `Ctrl+C` to stop everything cleanly):

```bash
# First run (seeds databases idempotently, then starts everything)
./start.sh --seed

# Subsequent runs
./start.sh
```

**Options & Environment Variables:**
- `--seed` — run idempotent `bundle exec rails db:seed` for `order_api`, `inventory_service`, and `notification_service` before starting
- `--no-kafka` — skip Kafka, Karafka consumers, and Sidekiq (starts only the 3 Rails HTTP APIs + `storefront_ui`)
- `--no-ui` — skip starting `storefront_ui` (React + TypeScript SPA)
- `-h`, `--help` — show usage, ports, options, and log locations
- `KAFKA_HOME=/path/to/kafka` — override the Kafka installation path (default: `/home/nitanshu/kafka`)

**What `start.sh` handles automatically:**
- Verifies PostgreSQL (`pg_isready`) and Redis (`redis-cli ping`) are running (and adds `~/.rbenv/shims` to `PATH` for non-interactive shells).
- Reuses any service already listening on its port (`9092`, `3000`, `3001`, `3002`, `5173`) instead of failing.
- Clears stale `tmp/pids/server.pid` files before launching Rails servers.
- Formats Kafka KRaft storage only if `<log.dirs>/meta.properties` is missing and ensures the `orders` and `inventory` topics exist (3 partitions, replication factor 1).
- Runs `npm install` in `storefront_ui/` automatically if `node_modules/` is missing.
- Waits for HTTP readiness (`/up` on `:3000`, `:3001`, `:3002`, and `:5173`) and prints a summary table of URLs, PIDs, and log paths.
- Cleanly stops every process it started on `Ctrl+C` (process-group `SIGTERM` with `SIGKILL` fallback), leaving pre-existing external services untouched.

| Process | Port / Endpoint | Log File |
| --- | --- | --- |
| Apache Kafka (KRaft) | `localhost:9092` (`orders`, `inventory`) | `.logs/kafka.log` |
| `order_api` | `http://localhost:3000` (`/up`) | `.logs/order_api.log` |
| `order_api` Karafka consumer | `order_api_inventory_group` | `.logs/order_api_karafka.log` |
| `inventory_service` | `http://localhost:3002` (`/up`) | `.logs/inventory_service.log` |
| `inventory_service` Karafka consumer | `inventory_service_orders_group` | `.logs/inventory_service_karafka.log` |
| `notification_service` | `http://localhost:3001` (`/up`) | `.logs/notification_service.log` |
| `notification_service` Karafka consumer | `notification_service_orders_group` | `.logs/notification_service_karafka.log` |
| `notification_service` Sidekiq worker | Redis DB `/1` (`DeliverNotificationWorker`) | `.logs/notification_service_sidekiq.log` |
| `storefront_ui` | `http://localhost:5173` | `.logs/storefront_ui.log` |

### Logs & Monitoring (`.logs/`)
When running via `./start.sh`, stdout and stderr for every managed process are redirected to `.logs/<process>.log` (gitignored via the root [.gitignore](file:///home/nitanshu/workspace/microservices-lab/.gitignore) and freshly truncated on each `./start.sh` run). Rails also continues writing its standard per-service logs to `<service>/log/development.log`.

| Log File | Contents |
| --- | --- |
| `.logs/kafka.log` | Apache Kafka broker (KRaft, `:9092`) startup, topic creation, and broker activity |
| `.logs/order_api.log` | `order_api` HTTP server (`:3000`) requests and logs |
| `.logs/order_api_karafka.log` | `order_api` Karafka consumer (`InventoryConsumer`) |
| `.logs/inventory_service.log` | `inventory_service` HTTP server (`:3002`) requests and logs |
| `.logs/inventory_service_karafka.log` | `inventory_service` Karafka consumer (`OrdersConsumer`) |
| `.logs/notification_service.log` | `notification_service` HTTP server (`:3001`) requests and logs |
| `.logs/notification_service_karafka.log` | `notification_service` Karafka consumer (`OrdersConsumer`) |
| `.logs/notification_service_sidekiq.log` | `notification_service` Sidekiq worker (`DeliverNotificationWorker`) |
| `.logs/storefront_ui.log` | React + Vite dev server (`:5173`) output and proxy logs |

Useful log inspection commands:

```bash
# Tail every service log at once
tail -f .logs/*.log

# Watch only the end-to-end Kafka + Sidekiq event pipeline
tail -f .logs/*_karafka.log .logs/notification_service_sidekiq.log

# Tail a single service
tail -f .logs/order_api.log

# Trace a specific order across all services
grep -rn "ORD-..." .logs/
```

### Manual Start (Separate Terminals)
Open separate terminals for the Karafka consumers and Sidekiq worker:

```bash
# Terminal 1: order_api Karafka
cd /home/nitanshu/workspace/microservices-lab/order_api && bundle exec karafka server

# Terminal 2: inventory_service Karafka
cd /home/nitanshu/workspace/microservices-lab/inventory_service && bundle exec karafka server

# Terminal 3: notification_service Karafka
cd /home/nitanshu/workspace/microservices-lab/notification_service && bundle exec karafka server

# Terminal 4: notification_service Sidekiq (email delivery + letter_opener)
cd /home/nitanshu/workspace/microservices-lab/notification_service && bundle exec sidekiq -C config/sidekiq.yml
```

Optional HTTP API servers:
```bash
cd /home/nitanshu/workspace/microservices-lab/order_api && bundle exec rails server -p 3000
cd /home/nitanshu/workspace/microservices-lab/notification_service && bundle exec rails server -p 3001
cd /home/nitanshu/workspace/microservices-lab/inventory_service && bundle exec rails server -p 3002
```

Frontend SPA (`storefront_ui`):
```bash
cd /home/nitanshu/workspace/microservices-lab/storefront_ui && npm install && npm run dev
# Opens at http://localhost:5173 (proxies /api/order, /api/inventory, /api/notification)
```

---

## Testing

### Automated Suites & Code Quality
```bash
# RSpec tests
(cd order_api && bundle exec rspec)
(cd inventory_service && bundle exec rspec)
(cd notification_service && bundle exec rspec)

# Lint & security checks
(cd order_api && bin/rubocop && bin/brakeman --quiet --no-pager --exit-on-warn --exit-on-error)
(cd inventory_service && bin/rubocop && bin/brakeman --quiet --no-pager --exit-on-warn --exit-on-error)
(cd notification_service && bin/rubocop && bin/brakeman --quiet --no-pager --exit-on-warn --exit-on-error)
```

### Interactive Console Guides
- [kafka.md](file:///home/nitanshu/workspace/microservices-lab/kafka.md) — Step-by-step `rails console` guide for the Kafka event-driven flow.
- [RAILS_CONSOLE_TESTING.md](file:///home/nitanshu/workspace/microservices-lab/RAILS_CONSOLE_TESTING.md) — Guide for testing the Phase 1 HTTP + Internal JWT flow.
- [ARCHITECTURE.md](file:///home/nitanshu/workspace/microservices-lab/ARCHITECTURE.md) — Phase 1 (HTTP + JWT) and Phase 2 (Kafka + Karafka) architecture diagrams and flowcharts.
