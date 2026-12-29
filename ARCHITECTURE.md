# Microservices Architecture & Flowcharts

This document captures both stages of the `microservices-lab` architecture:
- **Phase 1 (Before Kafka):** Service-to-service HTTP calls secured with HS256 Internal JWTs.
- **Phase 2 (Current — After Kafka):** Event-driven choreography using Apache Kafka + Karafka across all three services (happy path + out-of-stock failure path).

---

## Phase 1: Before Kafka (HTTP + Internal HS256 JWT)

In Phase 1, `inventory_service` was standalone and `order_api` communicated directly with `notification_service` over HTTP using `OrderNotificationWorker` and `InternalJwt`. *(The JWT endpoints `/internal/ping` and `POST /notifications` remain in place; only the `Order` `after_commit` enqueue to `OrderNotificationWorker` was commented out to avoid duplicate emails.)*

### 1A. Phase 1 Architecture Diagram

```mermaid
flowchart LR
    Client["Client / rails c"] -->|"HTTP / JSON (Client JWT)"| OrderAPI["order_api (Port 3000)"]

    subgraph OrderService["order_api"]
        OrderAPI --> OrderDB[("PostgreSQL (order_api)")]
        OrderAPI -->|"after_commit"| Redis0[("Redis DB /0")]
        Redis0 --> OrderWorker["OrderNotificationWorker"]
        OrderWorker --> NotifClient["NotificationClient + InternalJwt (HS256)"]
        OrderPing["GET /internal/ping"]
    end

    subgraph NotificationService["notification_service"]
        NotifAPI["notification_service (Port 3001)"] --> NotifAuth["InternalAuthenticatable (HS256 JWT)"]
        NotifAuth --> NotifDB[("PostgreSQL (notification_service)")]
        NotifAPI -->|"after_commit"| Redis1[("Redis DB /1")]
        Redis1 --> DeliverWorker["DeliverNotificationWorker"]
        DeliverWorker --> Mailer["NotificationMailer (order_email)"]
        NotifPing["GET /internal/ping"]
    end

    NotifClient -->|"POST /notifications (Bearer InternalJwt)"| NotifAPI
    NotifClient -.->|"GET /internal/ping (iss: order_api, aud: notification_service)"| NotifPing
    NotifAPI -.->|"GET /internal/ping (iss: notification_service, aud: order_api)"| OrderPing

    subgraph InventoryService["inventory_service (Standalone)"]
        InvAPI["inventory_service"] --> InvDB[("PostgreSQL (inventory_service)")]
    end
```

### 1B. Phase 1 Request–Response Flowchart

```mermaid
flowchart TD
    Start(["Create Order via POST /orders or rails c"]) --> CreateOrder["Orders::Create saves Order (status: pending_inventory) & OrderItems"]
    CreateOrder --> CommitOrder["DB Transaction Commits"]
    CommitOrder --> EnqueueOrderJob["Order after_commit: OrderNotificationWorker.perform_async(order.id)"]
    EnqueueOrderJob --> Redis0["Queued in Redis DB /0"]
    Redis0 --> RunOrderWorker["order_api Sidekiq runs OrderNotificationWorker"]
    RunOrderWorker --> OrderExists{"Order exists?"}
    OrderExists -- "No" --> EndNoop(["Return early"])
    OrderExists -- "Yes" --> SignJWT["InternalJwt.encode(iss: order_api, aud: notification_service, exp: 5m)"]
    SignJWT --> PostNotif["NotificationClient.notify -> POST http://localhost:3001/notifications"]

    PostNotif --> VerifyJWT{"notification_service: Valid Bearer JWT?"}
    VerifyJWT -- "No (missing, expired, wrong iss/aud)" --> Return401["Return 401 Unauthorized"]
    Return401 --> RaiseErr["NotificationClient raises RequestError"]
    RaiseErr --> RetryJob["Sidekiq retries OrderNotificationWorker (max 5)"]

    VerifyJWT -- "Yes" --> SaveNotif["Save Notification (status: pending) -> Return 201 Created"]
    SaveNotif --> EnqueueDeliver["Notification after_commit: DeliverNotificationWorker.perform_async(id)"]
    EnqueueDeliver --> Redis1["Queued in Redis DB /1"]
    Redis1 --> RunDeliverWorker["notification_service Sidekiq runs DeliverNotificationWorker"]
    RunDeliverWorker --> CheckSent{"Notification missing or status == sent?"}
    CheckSent -- "Yes" --> EndIdempotent(["Skip (idempotent)"])
    CheckSent -- "No" --> CheckEmail{"channel == email & recipient_contact present?"}
    CheckEmail -- "Yes" --> SendMail["NotificationMailer.order_email(notification).deliver_now"]
    CheckEmail -- "No" --> MarkSent["notification.update!(status: sent)"]
    SendMail --> MarkSent
    MarkSent --> Done(["Complete (status: sent)"])
```

---

## Phase 2: Current Architecture (Event-Driven with Apache Kafka + Karafka)

In Phase 2, all three services communicate asynchronously via Apache Kafka (`localhost:9092`) using two topics (`orders` and `inventory`, 3 partitions each), keyed by `order_number` to preserve per-order ordering.

### 2A. Current System Architecture Diagram

```mermaid
flowchart LR
    Client["Client / rails c"] -->|"POST /orders or Orders::Create"| OrderAPI["order_api (Port 3000)"]

    subgraph OrderService["order_api"]
        OrderAPI --> OrderDB[("PostgreSQL (order_api)")]
        OrderAPI -->|"after_commit"| OrderProd["OrderEventsProducer"]
        OrderInvCons["InventoryConsumer (order_api_inventory_group)"] --> OrderDB
        OrderInvCons --> OrderProd
    end

    subgraph Kafka["Apache Kafka 4.4.0 (localhost:9092)"]
        OrdersTopic["Topic: orders (3 partitions, key: order_number)"]
        InventoryTopic["Topic: inventory (3 partitions, key: order_number)"]
    end

    subgraph InventoryService["inventory_service (Port 3002)"]
        InvCons["OrdersConsumer (inventory_service_orders_group)"] --> ReserveSvc["ReserveStockService (with_lock)"]
        ReserveSvc --> InvDB[("PostgreSQL (inventory_service)")]
        InvCons --> InvProd["InventoryEventsProducer"]
    end

    subgraph NotificationService["notification_service (Port 3001)"]
        NotifCons["OrdersConsumer (notification_service_orders_group)"] --> NotifDB[("PostgreSQL (notification_service)")]
        NotifDB -->|"after_commit"| Redis1[("Redis DB /1")]
        Redis1 --> DeliverWorker["DeliverNotificationWorker"]
        DeliverWorker --> Mailer["NotificationMailer + letter_opener"]
    end

    OrderProd -->|"order.created / order.succeeded / order.failed"| OrdersTopic
    OrdersTopic -->|"order.created"| InvCons
    InvProd -->|"inventory.reserved / inventory.out_of_stock"| InventoryTopic
    InventoryTopic -->|"inventory.reserved / inventory.out_of_stock"| OrderInvCons
    OrdersTopic -->|"order.succeeded / order.failed"| NotifCons
```

### 2B. Current Event-Driven Flowchart (Happy Path & Failure Path)

```mermaid
flowchart TD
    Start(["Create Order via POST /orders or rails c"]) --> SaveOrder["Orders::Create saves Order (status: pending_inventory) & OrderItems"]
    SaveOrder --> PubCreated["Order after_commit: OrderEventsProducer.publish_order_created"]
    PubCreated --> TopicOrders1["Kafka topic: orders (event: order.created, key: order_number)"]

    TopicOrders1 --> InvConsume["inventory_service OrdersConsumer receives order.created"]
    InvConsume --> Reserve["ReserveStockService.call (with_lock + idempotency check)"]
    Reserve --> StockOK{"Stock available?"}

    StockOK -- "Yes (true)" --> EmitReserved["InventoryEventsProducer emits inventory.reserved to topic: inventory"]
    StockOK -- "No (false)" --> EmitOOS["InventoryEventsProducer emits inventory.out_of_stock to topic: inventory"]

    EmitReserved --> OrderConsumeRes["order_api InventoryConsumer receives inventory.reserved"]
    OrderConsumeRes --> Guard1{"order.status == pending_inventory?"}
    Guard1 -- "No" --> Skip1(["Skip (idempotent)"])
    Guard1 -- "Yes" --> ConfirmOrder["order.update!(status: confirmed)"]
    ConfirmOrder --> EmitSucceeded["OrderEventsProducer emits order.succeeded to topic: orders"]

    EmitOOS --> OrderConsumeOOS["order_api InventoryConsumer receives inventory.out_of_stock"]
    OrderConsumeOOS --> Guard2{"order.status == pending_inventory?"}
    Guard2 -- "No" --> Skip2(["Skip (idempotent)"])
    Guard2 -- "Yes" --> CancelOrder["order.update!(status: cancelled_out_of_stock)"]
    CancelOrder --> EmitFailed["OrderEventsProducer emits order.failed to topic: orders"]

    EmitSucceeded --> NotifConsume["notification_service OrdersConsumer (ignores order.created)"]
    EmitFailed --> NotifConsume

    NotifConsume --> IdemCheck{"Notification exists for idempotency_key?"}
    IdemCheck -- "Yes" --> Skip3(["Skip (idempotent)"])
    IdemCheck -- "No" --> CreateNotif["Create Notification (Order Placed Successfully / Order Cancelled - Out of Stock)"]
    CreateNotif --> EnqueueSidekiq["Notification after_commit -> DeliverNotificationWorker in Redis /1"]
    EnqueueSidekiq --> SendEmail["NotificationMailer delivers email (letter_opener) & marks status: sent"]
    SendEmail --> Done(["Flow Complete"])
```
