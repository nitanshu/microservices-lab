# Tech Lead Microservices & Interview Preparation Roadmap

Tailored to `microservices-lab` (`order_api`, `inventory_service`, `notification_service`).

---

## Phase 1: Containerization & Local Multi-Service Orchestration (Docker)

- [ ] Review `order_api/Dockerfile` and add multi-stage `Dockerfile`s for `inventory_service` and `notification_service`
- [ ] Create a root `docker-compose.yml` with PostgreSQL, Redis, Kafka (KRaft), 3 Rails servers, 3 Karafka consumers, and Sidekiq workers
- [ ] Add healthchecks (`pg_isready`, `redis-cli ping`, Kafka broker check, `/up`) and `depends_on` conditions
- [ ] Add a Kafka init container/script to auto-create `orders` and `inventory` topics (3 partitions, replication factor 1)
- [ ] Verify the full `order.created` -> `inventory.reserved` / `inventory.out_of_stock` -> `order.succeeded` / `order.failed` flow inside Docker Compose

---

## Phase 2: Kubernetes Deployment (`kind` / `minikube` / `k3d`)

- [ ] Spin up a local Kubernetes cluster (`kind` or `minikube`) with a local image registry
- [ ] Build and push/load `order_api`, `inventory_service`, and `notification_service` Docker images into the local cluster
- [ ] Create Kubernetes `ConfigMap`s and `Secret`s (`JWT_SECRET`, `INTERNAL_JWT_SECRET`, `DATABASE_URL`, `REDIS_URL`, `KAFKA_BROKERS`)
- [ ] Create separate `Deployment`s for Web APIs, Karafka consumers, and Sidekiq workers with CPU/memory requests & limits
- [ ] Configure Liveness and Readiness probes (`/up` for HTTP pods; process/heartbeat checks for Karafka and Sidekiq)
- [ ] Set up an Ingress (NGINX) routing `/orders`, `/inventory_items`, and `/notifications` behind a single host
- [ ] Test Horizontal Pod Autoscaler (HPA) and observe Kafka consumer group rebalancing across 3 partitions *(interview focus: why scaling Karafka pods beyond 3 partitions leaves extra pods idle)*

---

## Phase 3: Senior / Tech Lead Distributed Systems Patterns

- [ ] Implement the **Transactional Outbox Pattern** in `order_api` (`outbox_events` table + publisher worker) *(solves the dual-write problem when DB commits but Kafka is down)*
- [ ] Add a **Dead Letter Queue (DLQ)** and retry strategy in Karafka for poison-pill / malformed messages
- [ ] Implement **Saga Compensation**: handle order cancellation by emitting `order.cancelled` and releasing reserved stock in `inventory_service`
- [ ] Propagate `correlation_id` / `trace_id` across HTTP headers, Kafka message headers, and Sidekiq job logs
- [ ] Add structured JSON logging (`lograge`) and monitor Kafka consumer lag
- [ ] Add graceful shutdown handling (`SIGTERM`) for Puma, Sidekiq, and Karafka consumers

---

## Phase 4: Automated Testing & CI/CD Readiness

- [ ] Stub `OrderEventsProducer` in `order_api/spec/rails_helper.rb` so tests run in `< 1s` without a live Kafka broker
- [ ] Add Karafka consumer unit/integration specs for `OrdersConsumer` and `InventoryConsumer`
- [ ] Add JSON Schema / contract tests for `order.created`, `inventory.reserved`, `inventory.out_of_stock`, `order.succeeded`, and `order.failed`
- [ ] Create a GitHub Actions workflow running `bin/rubocop`, `bin/brakeman`, `bin/bundler-audit`, and `bundle exec rspec` across all 3 services

---

## Phase 5: Interview Talking Points & Architecture Defense

- [ ] **Partition Ordering:** Explain why `order_number` is used as the Kafka message key
- [ ] **Consumer Groups vs. Fan-out:** Explain why `inventory_service` and `notification_service` use distinct `group_id`s on topic `orders`
- [ ] **At-Least-Once Delivery & Idempotency:** Unique `idempotency_key` + `RecordNotUnique` in `notification_service`, `pending_inventory` guard in `order_api`, and `InventoryReservation` check in `inventory_service`
- [ ] **Concurrency & Deadlock Prevention:** `with_lock` + alphabetical SKU sorting in `ReserveStockService`
- [ ] **Security Boundaries:** External client JWT (`JWT_SECRET`) vs. internal service-to-service JWT (`INTERNAL_JWT_SECRET` with `iss`/`aud` validation)
- [ ] **Data Isolation:** Database-per-service pattern in PostgreSQL and Redis DB isolation (`/0` vs `/1`)
