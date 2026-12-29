import {
  Activity,
  GitBranch,
  LogOut,
  ShoppingBag,
  ShoppingCart,
  Store,
  User,
} from 'lucide-react'
import type { AppTab, AuthSession, ServiceHealthState } from '../types/api'

interface NavbarProps {
  activeTab: AppTab
  onTabChange: (tab: AppTab) => void
  health: ServiceHealthState | null
  session: AuthSession | null
  onOpenAuth: () => void
  onLogout: () => void
  cartCount: number
  onOpenCart: () => void
  pendingOrdersCount: number
}

export function Navbar({
  activeTab,
  onTabChange,
  health,
  session,
  onOpenAuth,
  onLogout,
  cartCount,
  onOpenCart,
  pendingOrdersCount,
}: NavbarProps) {
  const navItems: { id: AppTab; label: string; icon: typeof Store; badge?: number }[] = [
    { id: 'shop', label: 'Shop', icon: Store },
    {
      id: 'orders',
      label: 'Orders & Flow',
      icon: GitBranch,
      badge: pendingOrdersCount > 0 ? pendingOrdersCount : undefined,
    },
    { id: 'monitor', label: 'System Monitor', icon: Activity },
  ]

  const services = health
    ? [health.order_api, health.inventory_service, health.notification_service]
    : []

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => onTabChange('shop')}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-sky-500 text-white shadow-sm">
              <ShoppingBag className="h-5 w-5" />
            </div>
            <div>
              <div className="text-base font-bold leading-tight tracking-tight text-slate-900">
                LabStore
              </div>
              <div className="text-[11px] font-medium text-slate-500">
                Microservices Demo
              </div>
            </div>
          </button>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
            {navItems.map((item) => {
              const Icon = item.icon
              const active = activeTab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className={`relative flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${
                    active
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span className="ml-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-500 px-1.5 text-[11px] font-bold text-white">
                      {item.badge}
                    </span>
                  )}
                </button>
              )
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {services.length > 0 && (
            <div
              className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1.5 xl:flex"
              title="Live service health (/up)"
            >
              {services.map((svc) => (
                <span
                  key={svc.name}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    svc.online
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'bg-rose-50 text-rose-700'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      svc.online ? 'bg-emerald-500' : 'bg-rose-500'
                    }`}
                  />
                  {svc.label} :{svc.port}
                </span>
              ))}
            </div>
          )}

          {session ? (
            <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5">
              <div className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700">
                {session.customer.name.charAt(0).toUpperCase()}
              </div>
              <span className="hidden max-w-[120px] truncate text-sm font-medium text-slate-700 sm:inline">
                {session.customer.name}
              </span>
              <button
                type="button"
                onClick={onLogout}
                className="ml-1 rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                title="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
            >
              <User className="h-4 w-4" />
              <span className="hidden sm:inline">Sign in</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCart}
            className="relative flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-sm font-medium text-white transition hover:bg-slate-800"
          >
            <ShoppingCart className="h-4 w-4" />
            <span className="hidden sm:inline">Cart</span>
            <span
              className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-bold ${
                cartCount > 0
                  ? 'bg-indigo-400 text-slate-950'
                  : 'bg-slate-700 text-slate-200'
              }`}
            >
              {cartCount}
            </span>
          </button>
        </div>
      </div>

      {/* Mobile navigation */}
      <nav
        className="flex items-center gap-1 border-t border-slate-100 px-3 py-2 md:hidden"
        aria-label="Mobile navigation"
      >
        {navItems.map((item) => {
          const Icon = item.icon
          const active = activeTab === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onTabChange(item.id)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                active
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
              {item.badge !== undefined && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white">
                  {item.badge}
                </span>
              )}
            </button>
          )
        })}
      </nav>
    </header>
  )
}
