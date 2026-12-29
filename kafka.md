# Testing the Kafka Order Success Flow (`rails console`)

This guide covers the prerequisites, services, and `rails console` steps to test the end-to-end **happy path** across `order_api`, `inventory_service`, and `notification_service`:

1. `order_api` creates an order and emits `order.created` to topic `orders`.
2. `inventory_service` consumes `order.created`, reserves stock, and emits `inventory.reserved` to topic `inventory`.
3. `order_api` consumes `inventory.reserved`, updates the order status to `"confirmed"`, and emits `order.succeeded` to topic `orders`.
4. `notification_service` consumes `order.succeeded`, creates an idempotent `Notification` record, and delivers the email via Sidekiq + `letter_opener`.

---

## 1. Prerequisites

Ensure the backing services are running and topics/seeds exist before starting the apps:

### A. PostgreSQL & Redis
```bash
# Verify PostgreSQL is running
pg_isready

# Verify Redis is running (expected: PONG)
redis-cli ping
```
If Redis is stopped, start it with `sudo systemctl start redis-server` (or `redis-server --daemonize yes`).

### B. Apache Kafka (`localhost:9092`)
Ensure your native Apache Kafka 4.4.0 broker is running on `localhost:9092` and the `orders` and `inventory` topics exist:

```bash
# Check existing topics (should list: inventory, orders)
kafka-topics.sh --bootstrap-server localhost:9092 --list
```
*(If your Kafka scripts are not in `$PATH`, run them from your Kafka `bin/` directory, e.g. `/opt/kafka/bin/kafka-topics.sh`.)*

### C. Seed Data (If Not Already Seeded)
```bash
cd /home/nitanshu/workspace/microservices-lab/order_api && bundle exec rails db:seed
cd /home/nitanshu/workspace/microservices-lab/inventory_service && bundle exec rails db:seed
```
This ensures customer `rahul@example.com` exists in `order_api` and SKU `KB-101` has available stock in `inventory_service`.

---

## 2. Start the Services (Separate Terminals)

Open separate terminals for each process:

```bash
# Terminal 1: order_api Karafka consumer
cd /home/nitanshu/workspace/microservices-lab/order_api
bundle exec karafka server

# Terminal 2: inventory_service Karafka consumer
cd /home/nitanshu/workspace/microservices-lab/inventory_service
bundle exec karafka server

# Terminal 3: notification_service Karafka consumer
cd /home/nitanshu/workspace/microservices-lab/notification_service
bundle exec karafka server

# Terminal 4: notification_service Sidekiq worker (processes DeliverNotificationWorker + letter_opener)
cd /home/nitanshu/workspace/microservices-lab/notification_service
bundle exec sidekiq -C config/sidekiq.yml
```

### Optional: Start Rails HTTP Servers
The `rails console` flow only requires the 4 processes above. If you also want to hit HTTP endpoints (e.g. `GET /orders/:id`, `GET /inventory_items`, `GET /notifications`), start the Rails servers too:

```bash
# Terminal 5: order_api HTTP server (port 3000)
cd /home/nitanshu/workspace/microservices-lab/order_api && bundle exec rails server -p 3000

# Terminal 6: notification_service HTTP server (port 3001)
cd /home/nitanshu/workspace/microservices-lab/notification_service && bundle exec rails server -p 3001

# Terminal 7: inventory_service HTTP server (port 3002)
cd /home/nitanshu/workspace/microservices-lab/inventory_service && bundle exec rails server -p 3002
```

---

## 3. Run the Order Success Test in `order_api` `rails console`

Open `rails c` in `order_api`:

```bash
cd /home/nitanshu/workspace/microservices-lab/order_api
bundle exec rails c
```

Run the following snippet:

```ruby
customer = Customer.find_by!(email: "rahul@example.com")

order = Orders::Create.call(
  customer: customer,
  items: [
    { sku: "KB-101", quantity: 1, unit_price: 2500.00 }
  ]
)

puts "Created order: #{order.order_number} (initial status: #{order.status})"

# Wait 1-2 seconds for Kafka consumers to process, then reload:
sleep 2
order.reload
puts "Final status: #{order.status}"
# Expected => "confirmed"
```

---

## 4. Expected Logs & Verification

### Terminal Logs
1. **Terminal 2 (`inventory_service` Karafka):**
   ```text
   [inventory_service] ORD-... reserved -> emitted inventory.reserved
   ```
2. **Terminal 1 (`order_api` Karafka):**
   ```text
   [order_api] ORD-... confirmed -> emitted order.succeeded
   ```
3. **Terminal 3 (`notification_service` Karafka):**
   ```text
   [notification_service] ORD-... -> notification created for order.succeeded
   ```
4. **Terminal 4 (`notification_service` Sidekiq):**
   - `DeliverNotificationWorker` executes and delivers a single email via `letter_opener` with subject **`"Order Placed Successfully"`** to `rahul@example.com`.

### Inspect Records in Other Consoles (Optional)
- **`inventory_service` (`bundle exec rails c`):**
  ```ruby
  InventoryReservation.order(created_at: :desc).first
  # status: "reserved", sku: "KB-101", quantity: 1
  ```
- **`notification_service` (`bundle exec rails c`):**
  ```ruby
  n = Notification.order(created_at: :desc).first
  # n.event_type      => "order.succeeded"
  # n.title           => "Order Placed Successfully"
  # n.status          => "sent"
  # n.idempotency_key => "order_api:order.succeeded:<ORDER_NUMBER>:email"
  ```
