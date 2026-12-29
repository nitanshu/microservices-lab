import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  Bell,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  PackageCheck,
  PackageX,
  RefreshCw,
  Server,
  XCircle,
} from 'lucide-react'
import {
  fetchInventoryReservations,
  fetchNotifications,
  fetchOrder,
} from '../api/client'
import { getCatalogMeta } from '../data/catalog'
import type {
  InventoryReservation,
  NotificationRecord,
  Order,
} from '../types/api'
import {
  formatINR,
  formatTimestamp,
  getOrderStatusStyle,
} from '../utils/format'

interface OrderFlowTrackerProps {
  token: string
  order: Order
  onOrderUpdated: (updated: Order) => void
  onInventoryShouldRefresh: () => void
}

type StageState = 'done' | 'active' | 'failed' | 'waiting'

interface FlowStage {
  step: number
  title: string
  service: string
  topic?: string
  detail: string
  state: StageState
  timestamp?: string | null
  meta?: string
}

const MAX_POLL_DURATION_MS = 30_000
const POLL_INTERVAL_MS = 1_500

export function OrderFlowTracker({
  token,
  order: initialOrder,
  onOrderUpdated,
  onInventoryShouldRefresh,
}: OrderFlowTrackerProps) {
  const [order, setOrder] = useState<Order>(initialOrder)
  const [reservations, setReservations] = useState<InventoryReservation[]>([])
  const [notifications, setNotifications] = useState<NotificationRecord[]>([])
  const [refreshing, setRefreshing] = useState(false)
  const [lastUpdated, setLastUpdated] = useState<string | null>(null)
  const [pollingActive, setPollingActive] = useState(false)
  const [pollTimedOut, setPollTimedOut] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const onOrderUpdatedRef = useRef(onOrderUpdated)
  const onInventoryShouldRefreshRef = useRef(onInventoryShouldRefresh)
  onOrderUpdatedRef.current = onOrderUpdated
  onInventoryShouldRefreshRef.current = onInventoryShouldRefresh

  const prevStatusRef = useRef(initialOrder.status)

  useEffect(() => {
    setOrder(initialOrder)
    prevStatusRef.current = initialOrder.status
    setReservations([])
    setNotifications([])
    setPollTimedOut(false)
    setError(null)
  }, [initialOrder.id, initialOrder.order_number])

  const loadFlowState = useCallback(async () => {
    setRefreshing(true)
    try {
      const [orderRes, resRes, notifRes] = await Promise.allSettled([
        fetchOrder(token, initialOrder.id),
        fetchInventoryReservations(initialOrder.order_number),
        fetchNotifications(),
      ])

      const errors: string[] = []
      let latestOrder: Order | null = null

      if (orderRes.status === 'fulfilled') {
        latestOrder = orderRes.value
        setOrder(orderRes.value)
        onOrderUpdatedRef.current(orderRes.value)
        if (
          prevStatusRef.current === 'pending_inventory' &&
          orderRes.value.status !== 'pending_inventory'
        ) {
          onInventoryShouldRefreshRef.current()
        }
        prevStatusRef.current = orderRes.value.status
      } else {
        errors.push(`order_api: ${orderRes.reason instanceof Error ? orderRes.reason.message : 'unavailable'}`)
      }

      if (resRes.status === 'fulfilled') {
        setReservations(resRes.value)
      } else {
        errors.push(`inventory_service: ${resRes.reason instanceof Error ? resRes.reason.message : 'unavailable'}`)
      }

      let matchedNotifs: NotificationRecord[] = []
      if (notifRes.status === 'fulfilled') {
        matchedNotifs = notifRes.value.filter(
          (n) => n.subject_id === initialOrder.order_number,
        )
        setNotifications(matchedNotifs)
      } else {
        errors.push(`notification_service: ${notifRes.reason instanceof Error ? notifRes.reason.message : 'unavailable'}`)
      }

      setError(errors.length > 0 ? errors.join(' | ') : null)
      setLastUpdated(new Date().toISOString())

      const effectiveOrder = latestOrder ?? order
      const isPendingOrder = effectiveOrder.status === 'pending_inventory'
      const primaryNotif =
        matchedNotifs.find(
          (n) =>
            n.event_type === 'order.succeeded' || n.event_type === 'order.failed',
        ) ?? matchedNotifs[0]
      const isWaitingNotif = !primaryNotif || primaryNotif.status === 'pending'

      return isPendingOrder || isWaitingNotif
    } finally {
      setRefreshing(false)
    }
  }, [token, initialOrder.id, initialOrder.order_number])

  useEffect(() => {
    let cancelled = false
    let timerId: number | undefined
    const startedAt = Date.now()

    const poll = async () => {
      if (cancelled) return
      const shouldContinue = await loadFlowState()
      if (cancelled) return

      if (!shouldContinue) {
        setPollingActive(false)
        setPollTimedOut(false)
        return
      }

      if (Date.now() - startedAt >= MAX_POLL_DURATION_MS) {
        setPollingActive(false)
        setPollTimedOut(true)
        return
      }

      setPollingActive(true)
      timerId = window.setTimeout(() => void poll(), POLL_INTERVAL_MS)
    }

    setPollingActive(true)
    setPollTimedOut(false)
    void poll()

    return () => {
      cancelled = true
      if (timerId !== undefined) window.clearTimeout(timerId)
    }
  }, [initialOrder.id, initialOrder.order_number, loadFlowState])

  const statusStyle = getOrderStatusStyle(order.status)

  const isConfirmed = order.status === 'confirmed'
  const isCancelled = order.status === 'cancelled_out_of_stock'
  const isPending = order.status === 'pending_inventory'

  const primaryNotification =
    notifications.find(
      (n) => n.event_type === 'order.succeeded' || n.event_type === 'order.failed',
    ) ?? notifications[0]

  const hasReservations = reservations.length > 0

  const stages: FlowStage[] = [
    {
      step: 1,
      title: 'Order Created & Event Published',
      service: 'order_api (:3000)',
      topic: 'orders → order.created',
      detail: `Persisted in order_api DB with initial status pending_inventory and published order.created keyed by ${order.order_number}.`,
      state: 'done',
      timestamp: order.created_at,
      meta: `${order.order_items.length} line item${order.order_items.length === 1 ? '' : 's'} • ${formatINR(order.total_amount)}`,
    },
    {
      step: 2,
      title: isCancelled
        ? 'Insufficient Stock Detected'
        : hasReservations || isConfirmed
          ? 'Inventory Reserved'
          : 'Awaiting Inventory Reservation',
      service: 'inventory_service (:3002)',
      topic: isCancelled
        ? 'inventory → inventory.out_of_stock'
        : 'inventory → inventory.reserved',
      detail: isCancelled
        ? 'OrdersConsumer ran ReserveStockService (with_lock) and emitted inventory.out_of_stock.'
        : hasReservations
          ? `ReserveStockService locked and reserved ${reservations.reduce((s, r) => s + r.quantity, 0)} unit(s) across ${reservations.length} reservation row(s).`
          : isConfirmed
            ? 'Inventory check succeeded and emitted inventory.reserved.'
            : 'Waiting for inventory_service OrdersConsumer to process order.created.',
      state: isCancelled
        ? 'failed'
        : hasReservations || isConfirmed
          ? 'done'
          : 'active',
      timestamp: reservations[0]?.created_at ?? null,
      meta: hasReservations
        ? reservations.map((r) => `${r.sku} ×${r.quantity} (${r.status})`).join(', ')
        : undefined,
    },
    {
      step: 3,
      title: isConfirmed
        ? 'Order Confirmed'
        : isCancelled
          ? 'Order Cancelled (Out of Stock)'
          : 'Awaiting Order Status Update',
      service: 'order_api (:3000)',
      topic: isConfirmed
        ? 'orders → order.succeeded'
        : isCancelled
          ? 'orders → order.failed'
          : 'orders ← inventory',
      detail: isConfirmed
        ? 'InventoryConsumer transitioned order from pending_inventory → confirmed and emitted order.succeeded.'
        : isCancelled
          ? 'InventoryConsumer transitioned order from pending_inventory → cancelled_out_of_stock and emitted order.failed.'
          : 'Waiting for order_api InventoryConsumer to consume the inventory event.',
      state: isConfirmed ? 'done' : isCancelled ? 'failed' : hasReservations ? 'active' : 'waiting',
      timestamp: isConfirmed || isCancelled ? order.updated_at : null,
      meta: `Current status: ${order.status}`,
    },
    {
      step: 4,
      title: primaryNotification
        ? `Notification Stored (${primaryNotification.event_type})`
        : 'Awaiting Notification Record',
      service: 'notification_service (:3001)',
      topic: isCancelled ? 'orders ← order.failed' : 'orders ← order.succeeded',
      detail: primaryNotification
        ? `OrdersConsumer created an idempotent ${primaryNotification.channel} notification: "${primaryNotification.title}".`
        : 'Waiting for notification_service OrdersConsumer to create an idempotent notification row.',
      state: primaryNotification
        ? 'done'
        : isConfirmed || isCancelled
          ? 'active'
          : 'waiting',
      timestamp: primaryNotification?.created_at ?? null,
      meta: primaryNotification?.idempotency_key
        ? `key: ${primaryNotification.idempotency_key}`
        : undefined,
    },
    {
      step: 5,
      title:
        primaryNotification?.status === 'sent'
          ? 'Email Delivered (Sidekiq + Mailer)'
          : primaryNotification
            ? 'Queued for Email Delivery'
            : 'Awaiting Sidekiq Worker',
      service: 'Sidekiq + Redis /1',
      detail:
        primaryNotification?.status === 'sent'
          ? `DeliverNotificationWorker delivered email to ${primaryNotification.recipient_contact ?? 'recipient'} via ActionMailer / letter_opener.`
          : primaryNotification
            ? `Notification status is "${primaryNotification.status}". Waiting for DeliverNotificationWorker in Redis /1.`
            : 'Will execute once the Notification record commits.',
      state:
        primaryNotification?.status === 'sent'
          ? 'done'
          : primaryNotification
            ? 'active'
            : 'waiting',
      timestamp:
        primaryNotification?.status === 'sent' ? primaryNotification.updated_at : null,
      meta: primaryNotification?.recipient_contact
        ? `To: ${primaryNotification.recipient_contact}`
        : undefined,
    },
  ]

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-mono text-xl font-bold text-slate-900">
                {order.order_number}
              </h2>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusStyle.badgeClass}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${statusStyle.dotClass}`} />
                {statusStyle.label}
              </span>
              {pollingActive && (
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Live polling
                </span>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
              <span>Order ID: #{order.id}</span>
              <span>Placed: {formatTimestamp(order.created_at)}</span>
              {lastUpdated && <span>Checked: {formatTimestamp(lastUpdated)}</span>}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                Total Amount
              </div>
              <div className="text-xl font-extrabold text-slate-900">
                {formatINR(order.total_amount)}
              </div>
            </div>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void loadFlowState()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {pollTimedOut && (isPending || !primaryNotification || primaryNotification.status !== 'sent') && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
            Auto-polling paused after 30s because the order is still progressing. Verify Kafka, the Karafka consumers (<code className="font-mono">order_api</code>, <code className="font-mono">inventory_service</code>, <code className="font-mono">notification_service</code>), and Sidekiq are running, then click <strong>Refresh</strong>.
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}
      </div>

      {/* 5-Stage Microservices Pipeline */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Live Microservices Event Pipeline
            </h3>
            <p className="text-xs text-slate-500">
              End-to-end choreography across PostgreSQL, Apache Kafka topics, Karafka consumers &amp; Sidekiq
            </p>
          </div>
        </div>

        <div className="space-y-1">
          {stages.map((stage, idx) => {
            const isLast = idx === stages.length - 1
            const ringStyle =
              stage.state === 'done'
                ? 'border-emerald-200 bg-emerald-50/60'
                : stage.state === 'failed'
                  ? 'border-rose-200 bg-rose-50/70'
                  : stage.state === 'active'
                    ? 'border-amber-200 bg-amber-50/70'
                    : 'border-slate-200 bg-slate-50/50'

            const iconBg =
              stage.state === 'done'
                ? 'bg-emerald-500 text-white'
                : stage.state === 'failed'
                  ? 'bg-rose-500 text-white'
                  : stage.state === 'active'
                    ? 'bg-amber-500 text-white'
                    : 'bg-slate-200 text-slate-500'

            return (
              <div key={stage.step}>
                <div className={`rounded-xl border p-3.5 transition ${ringStyle}`}>
                  <div className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full shadow-xs ${iconBg}`}
                    >
                      {stage.state === 'done' ? (
                        <CheckCircle2 className="h-4.5 w-4.5" />
                      ) : stage.state === 'failed' ? (
                        <XCircle className="h-4.5 w-4.5" />
                      ) : stage.state === 'active' ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Clock className="h-4 w-4" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-bold text-slate-400">
                            STEP {stage.step}
                          </span>
                          <h4 className="text-sm font-bold text-slate-900">
                            {stage.title}
                          </h4>
                        </div>
                        {stage.timestamp && (
                          <span className="font-mono text-[11px] text-slate-500">
                            {formatTimestamp(stage.timestamp)}
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-md bg-white/80 px-2 py-0.5 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200/80">
                          <Server className="h-3 w-3 text-slate-400" />
                          {stage.service}
                        </span>
                        {stage.topic && (
                          <code className="rounded-md bg-slate-900/5 px-2 py-0.5 font-mono text-[11px] font-medium text-indigo-700">
                            {stage.topic}
                          </code>
                        )}
                      </div>

                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                        {stage.detail}
                      </p>

                      {stage.meta && (
                        <div className="mt-1.5 truncate font-mono text-[11px] text-slate-500">
                          {stage.meta}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {!isLast && (
                  <div className="flex justify-start pl-[26px] py-0.5">
                    <ArrowDown className="h-3.5 w-3.5 text-slate-300" />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Line Items & Cross-Service Records */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Order Line Items */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
            <PackageCheck className="h-4 w-4 text-indigo-600" />
            Order Line Items
          </h3>
          <div className="divide-y divide-slate-100">
            {order.order_items.map((item) => {
              const meta = getCatalogMeta(item.sku)
              const lineTotal = Number(item.unit_price) * item.quantity
              return (
                <div key={item.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {meta?.name ?? item.sku}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono">{item.sku}</span>
                      <span>
                        × {item.quantity} @ {formatINR(item.unit_price)}
                      </span>
                    </div>
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    {formatINR(lineTotal)}
                  </div>
                </div>
              )
            })}
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-slate-200 pt-3 text-sm font-bold text-slate-900">
            <span>Total</span>
            <span>{formatINR(order.total_amount)}</span>
          </div>
        </div>

        {/* Cross-Service Inspector */}
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-900">
              {isCancelled ? (
                <PackageX className="h-4 w-4 text-rose-500" />
              ) : (
                <PackageCheck className="h-4 w-4 text-emerald-600" />
              )}
              Inventory Reservations
            </h3>
            {reservations.length === 0 ? (
              <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
                {isCancelled
                  ? 'No stock reserved — order failed insufficient stock check.'
                  : 'No reservation rows found yet for this order number.'}
              </p>
            ) : (
              <div className="space-y-2">
                {reservations.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-mono font-bold text-slate-900">{r.sku}</span>
                      <span className="ml-2 text-slate-600">qty: {r.quantity}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        {r.status}
                      </span>
                      {r.expires_at && (
                        <span className="text-[11px] text-slate-500">
                          exp {formatTimestamp(r.expires_at)}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 pt-4">
            <h3 className="mb-2 flex items-center gap-2 text-sm font-bold text-slate-900">
              <Bell className="h-4 w-4 text-violet-600" />
              Notification Preview
            </h3>
            {primaryNotification ? (
              <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-3.5 text-xs">
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 font-semibold text-violet-900">
                    <Mail className="h-3.5 w-3.5" />
                    {primaryNotification.title}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                      primaryNotification.status === 'sent'
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    {primaryNotification.status}
                  </span>
                </div>
                <p className="leading-relaxed text-slate-700">{primaryNotification.body}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-slate-500">
                  <span>to: {primaryNotification.recipient_contact ?? '—'}</span>
                  <span>event: {primaryNotification.event_type}</span>
                </div>
              </div>
            ) : (
              <p className="rounded-xl bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
                No notification recorded yet for {order.order_number}.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
