# Rails Console (`rails c`) Request–Response Cycle Guide

This guide walks through testing the full request–response cycle between `order_api` (port `3000`) and `notification_service` (port `3001`) directly from `rails c`.

---

## 1. Prerequisites (Start Both Services & Workers)

Ensure Redis is running (`redis-cli ping` returns `PONG`), then start these 4 processes in separate terminals:

```bash
# Terminal 1: order_api web server (port 3000)
cd /home/nitanshu/workspace/microservices-lab/order_api
bundle exec rails server -p 3000

# Terminal 2: order_api Sidekiq worker (Redis DB /0)
cd /home/nitanshu/workspace/microservices-lab/order_api
bundle exec sidekiq -C config/sidekiq.yml

# Terminal 3: notification_service web server (port 3001)
cd /home/nitanshu/workspace/microservices-lab/notification_service
bundle exec rails server -p 3001

# Terminal 4: notification_service Sidekiq worker (Redis DB /1)
cd /home/nitanshu/workspace/microservices-lab/notification_service
bundle exec sidekiq -C config/sidekiq.yml
```

---

## 2. From `order_api` Console (`bundle exec rails c`)

Open `rails c` in `order_api`:

```bash
cd /home/nitanshu/workspace/microservices-lab/order_api
bundle exec rails c
```

### A. Verify Two-Way Internal JWT Auth (`/internal/ping`)

```ruby
require "net/http"
require "json"

# 1. Valid call: order_api -> notification_service (expects 200)
uri = URI("http://localhost:3001/internal/ping")
req = Net::HTTP::Get.new(uri)
req["Authorization"] = "Bearer #{InternalJwt.encode(issuer: 'order_api', audience: 'notification_service')}"
res = Net::HTTP.start(uri.host, uri.port) { |http| http.request(req) }
puts "Valid ping: #{res.code} #{res.body}"

# 2. Invalid audience (expects 401)
bad_req = Net::HTTP::Get.new(uri)
bad_req["Authorization"] = "Bearer #{InternalJwt.encode(issuer: 'order_api', audience: 'order_api')}"
bad_res = Net::HTTP.start(uri.host, uri.port) { |http| http.request(bad_req) }
puts "Wrong audience: #{bad_res.code} #{bad_res.body}"

# 3. Missing token (expects 401)
unauth_res = Net::HTTP.get_response(uri)
puts "Missing token: #{unauth_res.code} #{unauth_res.body}"
```

### B. Create an Order and Trigger the Async Notification Cycle

```ruby
customer = Customer.find_by!(email: "rahul@example.com")

order = Orders::Create.call(
  customer: customer,
  items: [
    { sku: "KB-101", quantity: 1, unit_price: 2500.00 }
  ]
)

order.order_number
```

What happens automatically after `order` commits:
1. `Order` (`after_commit :enqueue_order_notification, on: :create`) enqueues `OrderNotificationWorker` in Redis `/0`.
2. `order_api` Sidekiq executes `OrderNotificationWorker`, which calls `NotificationClient.notify(...)` with a fresh `InternalJwt` (`iss: "order_api"`, `aud: "notification_service"`).
3. `notification_service` verifies the JWT, saves the `Notification` record (`status: "pending"`), and enqueues `DeliverNotificationWorker` in Redis `/1`.
4. `notification_service` Sidekiq executes `DeliverNotificationWorker`, delivers the email via `NotificationMailer.order_email`, and updates `status` to `"sent"`.

### C. Verify the Result from `order_api` Console

```ruby
res = Net::HTTP.get_response(URI("http://localhost:3001/notifications"))
notifications = JSON.parse(res.body)
match = notifications.find { |n| n["subject_id"] == order.order_number }

pp match
# Expect:
# "status" => "sent"
# "source_service" => "order_api"
# "event_type" => "order.created"
# "recipient_contact" => "rahul@example.com"
```

### D. (Optional) Call `NotificationClient.notify` Synchronously

To inspect the direct HTTP request–response cycle without waiting for Sidekiq:

```ruby
response = NotificationClient.notify(
  recipient_id: customer.id.to_s,
  recipient_contact: customer.email,
  event_type: "order.created",
  source_service: "order_api",
  subject_type: "Order",
  subject_id: "ORD-MANUAL-TEST",
  channel: "email",
  title: "Manual Console Test",
  body: "Direct synchronous NotificationClient call."
)

pp response
```

---

## 3. From `notification_service` Console (`bundle exec rails c`)

Open `rails c` in `notification_service`:

```bash
cd /home/nitanshu/workspace/microservices-lab/notification_service
bundle exec rails c
```

### A. Inspect the Saved & Delivered Notification

```ruby
  notification = Notification.order(created_at: :desc).first
pp notification.attributes
# Check:
# notification.status          => "sent"
# notification.source_service  => "order_api"
# notification.event_type      => "order.created"
# notification.recipient_contact => "rahul@example.com"
```

### B. Ping `order_api` from `notification_service` Console

```ruby
require "net/http"

uri = URI("#{ENV.fetch('ORDER_API_URL', 'http://localhost:3000')}/internal/ping")
req = Net::HTTP::Get.new(uri)
req["Authorization"] = "Bearer #{InternalJwt.encode(issuer: 'notification_service', audience: 'order_api')}"

res = Net::HTTP.start(uri.host, uri.port) { |http| http.request(req) }
puts "#{res.code} #{res.body}"
# Expect: 200 {"status":"ok","service":"order_api","caller":"notification_service"}
```
