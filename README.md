# Microservices Lab

An event-driven Ruby on Rails 8.1 microservices workspace demonstrating order processing, inventory reservation, and asynchronous notifications using **PostgreSQL**, **Redis + Sidekiq**, **HS256 JWT authentication**, and **Apache Kafka + Karafka**.

---

## Services Overview

| Service | Port | Database | Redis DB | Responsibility |
| --- | --- | --- | --- | --- |
| [`order_api`](file:///home/nitanshu/workspace/microservices-lab/order_api) | `3000` | `order_api_*` | `/0` | Customer & JWT auth, order creation, publishes `order.created`, `order.succeeded`, `order.failed`; consumes `inventory` |
| [`inventory_service`](file:///home/nitanshu/workspace/microservices-lab/inventory_service) | `3002` | `inventory_service_*` | — | Manages `InventoryItem` & `InventoryReservation`; consumes `order.created`, reserves stock, publishes `inventory.reserved` / `inventory.out_of_stock` |
| [`notification_service`](file:///home/nitanshu/workspace/microservices-lab/notification_service) | `3001` | `notification_service_*` | `/1` | Consumes `order.succeeded` & `order.failed`, stores idempotent `Notification` rows, delivers emails via Sidekiq + `letter_opener` |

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
