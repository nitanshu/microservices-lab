import { useCallback, useEffect, useState } from 'react'
import {
  Activity,
  Bell,
  Boxes,
  Lock,
  RefreshCw,
} from 'lucide-react'
import {
  fetchInventoryItems,
  fetchInventoryReservations,
  fetchNotifications,
} from '../api/client'
import type {
  InventoryItem,
  InventoryReservation,
  NotificationRecord,
  ServiceHealthState,
} from '../types/api'
import { formatTimestamp } from '../utils/format'

interface SystemMonitorPageProps {
  health: ServiceHealthState | null
  onRefreshHealth: () => void
}

export function SystemMonitorPage({
  health,
  onRefreshHealth,
}: SystemMonitorPageProps) {
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([])
  const [reservations, setReservations] = useState<InventoryReservation[]>([])
  const [notifications, setNotifications] = useState<NotificationRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [autoRefresh, setAutoRefresh] = useState(true)
  const [lastRefreshed, setLastRefreshed] = useState<string | null>(null)
  const [errors, setErrors] = useState<string[]>([])

  const refreshAll = useCallback(async () => {
    setLoading(true)
    onRefreshHealth()
    try {
      const [itemsRes, resRes, notifRes] = await Promise.allSettled([
        fetchInventoryItems(),
        fetchInventoryReservations(),
        fetchNotifications(),
      ])

      const nextErrors: string[] = []

      if (itemsRes.status === 'fulfilled') {
        setInventoryItems(itemsRes.value)
      } else {
        nextErrors.push('inventory_items unreachable')
      }

      if (resRes.status === 'fulfilled') {
        setReservations(resRes.value)
      } else {
        nextErrors.push('inventory_reservations unreachable')
      }

      if (notifRes.status === 'fulfilled') {
        setNotifications(notifRes.value)
      } else {
        nextErrors.push('notifications unreachable')
      }

      setErrors(nextErrors)
      setLastRefreshed(new Date().toISOString())
    } finally {
      setLoading(false)
    }
  }, [onRefreshHealth])

  useEffect(() => {
    void refreshAll()
  }, [refreshAll])

  useEffect(() => {
    if (!autoRefresh) return
    const intervalId = window.setInterval(() => {
      void refreshAll()
    }, 3000)
    return () => window.clearInterval(intervalId)
  }, [autoRefresh, refreshAll])

  const services = health
    ? [health.order_api, health.inventory_service, health.notification_service]
    : []

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900">
            <Activity className="h-6 w-6 text-indigo-600" />
            System Monitor
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            Live database snapshots from <code className="font-mono text-xs">inventory_service</code> and{' '}
            <code className="font-mono text-xs">notification_service</code>
            {lastRefreshed && ` • Updated ${formatTimestamp(lastRefreshed)}`}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
            />
            Auto-refresh (3s)
          </label>
          <button
            type="button"
            disabled={loading}
            onClick={() => void refreshAll()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh Now
          </button>
        </div>
      </div>

      {/* Health Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {services.map((svc) => (
          <div
            key={svc.name}
            className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs"
          >
            <div>
              <div className="font-mono text-sm font-bold text-slate-900">{svc.name}</div>
              <div className="text-xs text-slate-500">localhost:{svc.port} • GET /up</div>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                svc.online
                  ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                  : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  svc.online ? 'bg-emerald-500' : 'bg-rose-500'
                }`}
              />
              {svc.online ? 'Online' : 'Offline'}
            </span>
          </div>
        ))}
      </div>

      {errors.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800">
          Partial data: {errors.join(', ')}
        </div>
      )}

      {/* Inventory Stock Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Boxes className="h-4 w-4 text-emerald-600" />
            Inventory Items
          </h2>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
            {inventoryItems.length} rows
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-2.5">SKU</th>
                <th className="px-5 py-2.5">Warehouse</th>
                <th className="px-5 py-2.5 text-right">Available</th>
                <th className="px-5 py-2.5 text-right">Reserved</th>
                <th className="px-5 py-2.5">Status</th>
                <th className="px-5 py-2.5">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {inventoryItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-400">
                    No inventory items loaded.
                  </td>
                </tr>
              ) : (
                inventoryItems.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50">
                    <td className="px-5 py-2.5 font-mono font-bold text-slate-900">
                      {item.sku}
                    </td>
                    <td className="px-5 py-2.5 font-mono text-slate-600">
                      {item.warehouse_code}
                    </td>
                    <td className="px-5 py-2.5 text-right font-bold text-slate-900">
                      {item.available_quantity}
                    </td>
                    <td className="px-5 py-2.5 text-right font-medium text-indigo-700">
                      {item.reserved_quantity}
                    </td>
                    <td className="px-5 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          item.available_quantity === 0
                            ? 'bg-rose-100 text-rose-700'
                            : item.available_quantity <= 5
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td className="px-5 py-2.5 font-mono text-[11px] text-slate-500">
                      {formatTimestamp(item.updated_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Reservations Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Lock className="h-4 w-4 text-sky-600" />
            Recent Inventory Reservations
          </h2>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
            {reservations.length} rows
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-2.5">Order Number</th>
                <th className="px-5 py-2.5">SKU</th>
                <th className="px-5 py-2.5 text-right">Qty</th>
                <th className="px-5 py-2.5">Status</th>
                <th className="px-5 py-2.5">Expires At</th>
                <th className="px-5 py-2.5">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {reservations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-400">
                    No inventory reservations recorded yet.
                  </td>
                </tr>
              ) : (
                reservations.slice(0, 25).map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-5 py-2.5 font-mono font-bold text-slate-900">
                      {r.order_number}
                    </td>
                    <td className="px-5 py-2.5 font-mono text-slate-700">{r.sku}</td>
                    <td className="px-5 py-2.5 text-right font-bold text-slate-900">
                      {r.quantity}
                    </td>
                    <td className="px-5 py-2.5">
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        {r.status}
                      </span>
                    </td>
                    <td className="px-5 py-2.5 font-mono text-[11px] text-slate-500">
                      {formatTimestamp(r.expires_at)}
                    </td>
                    <td className="px-5 py-2.5 font-mono text-[11px] text-slate-500">
                      {formatTimestamp(r.created_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Notifications Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Bell className="h-4 w-4 text-violet-600" />
            Recent Notifications
          </h2>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
            {notifications.length} rows
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-2.5">Order / Subject</th>
                <th className="px-5 py-2.5">Event</th>
                <th className="px-5 py-2.5">Title</th>
                <th className="px-5 py-2.5">Recipient</th>
                <th className="px-5 py-2.5">Status</th>
                <th className="px-5 py-2.5">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {notifications.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-slate-400">
                    No notifications recorded yet.
                  </td>
                </tr>
              ) : (
                notifications.slice(0, 25).map((n) => (
                  <tr key={n.id} className="hover:bg-slate-50">
                    <td className="px-5 py-2.5 font-mono font-bold text-slate-900">
                      {n.subject_id}
                    </td>
                    <td className="px-5 py-2.5 font-mono text-[11px] text-indigo-700">
                      {n.event_type}
                    </td>
                    <td className="max-w-[240px] truncate px-5 py-2.5 font-medium text-slate-800">
                      {n.title}
                    </td>
                    <td className="px-5 py-2.5 text-slate-600">
                      {n.recipient_contact ?? '—'}
                    </td>
                    <td className="px-5 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          n.status === 'sent'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-amber-100 text-amber-700'
                        }`}
                      >
                        {n.status}
                      </span>
                    </td>
                    <td className="px-5 py-2.5 font-mono text-[11px] text-slate-500">
                      {formatTimestamp(n.created_at)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
