import { useMemo, useState } from 'react'
import {
  GitBranch,
  KeyRound,
  Package,
  RefreshCw,
  Search,
  ShoppingBag,
} from 'lucide-react'
import type { AuthSession, Order } from '../types/api'
import {
  SEEDED_CUSTOMERS,
  formatINR,
  formatRelativeTime,
  getOrderStatusStyle,
} from '../utils/format'
import { OrderFlowTracker } from './OrderFlowTracker'

type OrderStatusFilter =
  | 'all'
  | 'pending_inventory'
  | 'confirmed'
  | 'cancelled_out_of_stock'

interface OrdersPageProps {
  session: AuthSession | null
  orders: Order[]
  loadingOrders: boolean
  ordersError: string | null
  selectedOrderId: number | null
  onSelectOrder: (orderId: number) => void
  onRefreshOrders: () => void
  onOrderUpdated: (updated: Order) => void
  onInventoryShouldRefresh: () => void
  onOpenAuth: () => void
  onQuickLogin: (email: string) => void
  onGoToShop: () => void
}

export function OrdersPage({
  session,
  orders,
  loadingOrders,
  ordersError,
  selectedOrderId,
  onSelectOrder,
  onRefreshOrders,
  onOrderUpdated,
  onInventoryShouldRefresh,
  onOpenAuth,
  onQuickLogin,
  onGoToShop,
}: OrdersPageProps) {
  const [statusFilter, setStatusFilter] = useState<OrderStatusFilter>('all')
  const [search, setSearch] = useState('')

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase()
    return orders.filter((order) => {
      if (statusFilter !== 'all' && order.status !== statusFilter) return false
      if (!q) return true
      return (
        order.order_number.toLowerCase().includes(q) ||
        order.order_items.some((i) => i.sku.toLowerCase().includes(q))
      )
    })
  }, [orders, statusFilter, search])

  const selectedOrder =
    orders.find((o) => o.id === selectedOrderId) ?? filteredOrders[0] ?? orders[0] ?? null

  if (!session) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6">
        <div className="rounded-3xl border border-slate-200 bg-white p-10 shadow-xs">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <KeyRound className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-bold text-slate-900">
            Sign in to View Orders &amp; Live Flow
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">
            Orders are scoped to the authenticated customer via HS256 JWT (<code className="font-mono text-xs">GET /orders</code>). Pick a seeded customer below or sign in with your own email.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            {SEEDED_CUSTOMERS.map((cust) => (
              <button
                key={cust.email}
                type="button"
                onClick={() => onQuickLogin(cust.email)}
                className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100"
              >
                Continue as {cust.name}
              </button>
            ))}
            <button
              type="button"
              onClick={onOpenAuth}
              className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
            >
              Sign in / Register
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900">
            <GitBranch className="h-6 w-6 text-indigo-600" />
            Orders &amp; Live Event Flow
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Showing orders for <strong className="text-slate-700">{session.customer.name}</strong> ({session.customer.email})
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefreshOrders}
            disabled={loadingOrders}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingOrders ? 'animate-spin' : ''}`} />
            Refresh List
          </button>
          <button
            type="button"
            onClick={onGoToShop}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            New Order
          </button>
        </div>
      </div>

      {ordersError && (
        <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700">
          {ordersError}
        </div>
      )}

      {orders.length === 0 && !loadingOrders ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <Package className="mx-auto h-10 w-10 text-slate-300" />
          <h3 className="mt-3 text-sm font-semibold text-slate-800">No orders yet</h3>
          <p className="mt-1 text-xs text-slate-500">
            Head to the Shop tab to place your first order and watch the Kafka event flow live.
          </p>
          <button
            type="button"
            onClick={onGoToShop}
            className="mt-4 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
          >
            Browse Catalog
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Panel: Orders List */}
          <aside className="lg:col-span-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="relative mb-3">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search order # or SKU..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none transition focus:border-indigo-400 focus:bg-white"
                />
              </div>

              <div className="mb-3 flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'pending_inventory', label: 'Pending' },
                    { id: 'confirmed', label: 'Confirmed' },
                    { id: 'cancelled_out_of_stock', label: 'Cancelled' },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setStatusFilter(pill.id)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                      statusFilter === pill.id
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>

              <div className="max-h-[640px] space-y-2 overflow-y-auto pr-1">
                {filteredOrders.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    No orders match this filter.
                  </div>
                ) : (
                  filteredOrders.map((order) => {
                    const active = selectedOrder?.id === order.id
                    const style = getOrderStatusStyle(order.status)
                    const unitCount = order.order_items.reduce(
                      (sum, i) => sum + i.quantity,
                      0,
                    )

                    return (
                      <button
                        key={order.id}
                        type="button"
                        onClick={() => onSelectOrder(order.id)}
                        className={`w-full rounded-xl border p-3.5 text-left transition ${
                          active
                            ? 'border-indigo-400 bg-indigo-50/70 ring-1 ring-indigo-200'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-slate-900">
                            {order.order_number}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${style.badgeClass}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${style.dotClass}`} />
                            {style.label}
                          </span>
                        </div>
                        <div className="mt-2 flex items-center justify-between text-xs">
                          <span className="text-slate-500">
                            {unitCount} {unitCount === 1 ? 'unit' : 'units'} •{' '}
                            {formatRelativeTime(order.created_at)}
                          </span>
                          <span className="font-bold text-slate-900">
                            {formatINR(order.total_amount)}
                          </span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {order.order_items.map((item) => (
                            <span
                              key={item.id}
                              className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600"
                            >
                              {item.sku}×{item.quantity}
                            </span>
                          ))}
                        </div>
                      </button>
                    )
                  })
                )}
              </div>
            </div>
          </aside>

          {/* Right Panel: Selected Order Live Flow Tracker */}
          <section className="lg:col-span-8">
            {selectedOrder && (
              <OrderFlowTracker
                token={session.token}
                order={selectedOrder}
                onOrderUpdated={onOrderUpdated}
                onInventoryShouldRefresh={onInventoryShouldRefresh}
              />
            )}
          </section>
        </div>
      )}
    </div>
  )
}
