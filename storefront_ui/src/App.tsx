import { useCallback, useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Info, XCircle } from 'lucide-react'
import {
  checkServicesHealth,
  createOrder,
  fetchInventoryItems,
  fetchOrders,
  loginWithEmail,
} from './api/client'
import { AuthModal } from './components/AuthModal'
import { CartDrawer } from './components/CartDrawer'
import { CatalogPage } from './components/CatalogPage'
import { Navbar } from './components/Navbar'
import { OrdersPage } from './components/OrdersPage'
import { SystemMonitorPage } from './components/SystemMonitorPage'
import { mergeCatalogWithInventory } from './data/catalog'
import type {
  AppTab,
  AuthSession,
  CartItem,
  CatalogProduct,
  InventoryItem,
  Order,
  ServiceHealthState,
  ToastMessage,
} from './types/api'

const AUTH_STORAGE_KEY = 'labstore_auth_session_v1'
const CART_STORAGE_KEY = 'labstore_cart_v1'

function loadStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('shop')
  const [health, setHealth] = useState<ServiceHealthState | null>(null)
  const [session, setSession] = useState<AuthSession | null>(() =>
    loadStoredJson<AuthSession | null>(AUTH_STORAGE_KEY, null),
  )
  const [cart, setCart] = useState<CartItem[]>(() =>
    loadStoredJson<CartItem[]>(CART_STORAGE_KEY, []),
  )
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([])
  const [loadingInventory, setLoadingInventory] = useState(false)
  const [inventoryError, setInventoryError] = useState<string | null>(null)

  const [orders, setOrders] = useState<Order[]>([])
  const [loadingOrders, setLoadingOrders] = useState(false)
  const [ordersError, setOrdersError] = useState<string | null>(null)
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null)

  const [cartOpen, setCartOpen] = useState(false)
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [pendingAction, setPendingAction] = useState<
    | { type: 'checkout_cart' }
    | { type: 'order_now'; product: CatalogProduct; quantity: number }
    | null
  >(null)

  const [placingOrder, setPlacingOrder] = useState(false)
  const [orderingSku, setOrderingSku] = useState<string | null>(null)
  const [toasts, setToasts] = useState<ToastMessage[]>([])

  const pushToast = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    setToasts((prev) => [...prev.slice(-3), { id, type, text }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 4000)
  }, [])

  useEffect(() => {
    try {
      if (session) {
        window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session))
      } else {
        window.localStorage.removeItem(AUTH_STORAGE_KEY)
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [session])

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart))
    } catch {
      // Ignore storage quota errors
    }
  }, [cart])

  const refreshHealth = useCallback(async () => {
    const next = await checkServicesHealth()
    setHealth(next)
  }, [])

  const refreshInventory = useCallback(async () => {
    setLoadingInventory(true)
    try {
      const items = await fetchInventoryItems()
      setInventoryItems(items)
      setInventoryError(null)
    } catch (err) {
      setInventoryError(
        err instanceof Error ? err.message : 'Unable to reach inventory_service',
      )
    } finally {
      setLoadingInventory(false)
    }
  }, [])

  const refreshOrders = useCallback(async (tokenOverride?: string) => {
    const token = tokenOverride ?? session?.token
    if (!token) {
      setOrders([])
      return
    }
    setLoadingOrders(true)
    try {
      const list = await fetchOrders(token)
      setOrders(list)
      setOrdersError(null)
      setSelectedOrderId((prev) =>
        prev && list.some((o) => o.id === prev) ? prev : (list[0]?.id ?? null),
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to fetch orders'
      setOrdersError(message)
      if (err && typeof err === 'object' && 'status' in err && err.status === 401) {
        setSession(null)
        pushToast('info', 'Session expired — please sign in again.')
      }
    } finally {
      setLoadingOrders(false)
    }
  }, [session?.token, pushToast])

  useEffect(() => {
    void refreshHealth()
    void refreshInventory()
    const timer = window.setInterval(() => {
      void refreshHealth()
    }, 10_000)
    return () => window.clearInterval(timer)
  }, [refreshHealth, refreshInventory])

  useEffect(() => {
    if (session?.token) {
      void refreshOrders(session.token)
    } else {
      setOrders([])
      setSelectedOrderId(null)
    }
  }, [session?.token, refreshOrders])

  const products = useMemo(
    () => mergeCatalogWithInventory(inventoryItems),
    [inventoryItems],
  )

  const productsBySku = useMemo(
    () => new Map(products.map((p) => [p.sku, p])),
    [products],
  )

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart],
  )

  const pendingOrdersCount = useMemo(
    () => orders.filter((o) => o.status === 'pending_inventory').length,
    [orders],
  )

  const handleAddToCart = (product: CatalogProduct, quantity: number) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.sku === product.sku)
      if (existing) {
        return prev.map((item) =>
          item.sku === product.sku
            ? { ...item, quantity: item.quantity + quantity }
            : item,
        )
      }
      return [
        ...prev,
        {
          sku: product.sku,
          name: product.name,
          category: product.category,
          unitPrice: product.price,
          quantity,
          accentGradient: product.accentGradient,
          iconKey: product.iconKey,
        },
      ]
    })
    pushToast('success', `Added ${quantity} × ${product.name} to cart`)
  }

  const handleUpdateCartQuantity = (sku: string, quantity: number) => {
    if (quantity <= 0) {
      setCart((prev) => prev.filter((item) => item.sku !== sku))
      return
    }
    setCart((prev) =>
      prev.map((item) => (item.sku === sku ? { ...item, quantity } : item)),
    )
  }

  const handleRemoveCartItem = (sku: string) => {
    setCart((prev) => prev.filter((item) => item.sku !== sku))
  }

  const submitCartOrder = useCallback(
    async (activeSession: AuthSession) => {
      if (cart.length === 0) return
      setPlacingOrder(true)
      try {
        const order = await createOrder(
          activeSession.token,
          cart.map((item) => ({
            sku: item.sku,
            quantity: item.quantity,
            unit_price: item.unitPrice,
          })),
        )
        setCart([])
        setCartOpen(false)
        setOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)])
        setSelectedOrderId(order.id)
        setActiveTab('orders')
        pushToast('success', `Order ${order.order_number} placed! Tracking event flow...`)
        void refreshInventory()
      } catch (err) {
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Failed to place order',
        )
      } finally {
        setPlacingOrder(false)
      }
    },
    [cart, pushToast, refreshInventory],
  )

  const submitSingleOrder = useCallback(
    async (activeSession: AuthSession, product: CatalogProduct, quantity: number) => {
      setOrderingSku(product.sku)
      try {
        const order = await createOrder(activeSession.token, [
          {
            sku: product.sku,
            quantity,
            unit_price: product.price,
          },
        ])
        setOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)])
        setSelectedOrderId(order.id)
        setActiveTab('orders')
        pushToast('success', `Order ${order.order_number} placed! Tracking event flow...`)
        void refreshInventory()
      } catch (err) {
        pushToast(
          'error',
          err instanceof Error ? err.message : 'Failed to place order',
        )
      } finally {
        setOrderingSku(null)
      }
    },
    [pushToast, refreshInventory],
  )

  const handlePlaceCartOrder = () => {
    if (!session) {
      setCartOpen(false)
      setPendingAction({ type: 'checkout_cart' })
      setAuthModalOpen(true)
      return
    }
    void submitCartOrder(session)
  }

  const handleOrderNow = (product: CatalogProduct, quantity: number) => {
    if (!session) {
      setPendingAction({ type: 'order_now', product, quantity })
      setAuthModalOpen(true)
      return
    }
    void submitSingleOrder(session, product, quantity)
  }

  const handleAuthenticated = (nextSession: AuthSession) => {
    setSession(nextSession)
    pushToast('success', `Signed in as ${nextSession.customer.name}`)

    const action = pendingAction
    setPendingAction(null)
    if (action?.type === 'checkout_cart') {
      void submitCartOrder(nextSession)
    } else if (action?.type === 'order_now') {
      void submitSingleOrder(nextSession, action.product, action.quantity)
    }
  }

  const handleQuickLogin = async (email: string) => {
    try {
      const nextSession = await loginWithEmail(email)
      handleAuthenticated(nextSession)
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Sign in failed')
    }
  }

  const handleLogout = () => {
    setSession(null)
    setOrders([])
    setSelectedOrderId(null)
    pushToast('info', 'Signed out')
  }

  const handleOrderUpdated = useCallback((updated: Order) => {
    setOrders((prev) =>
      prev.map((o) => (o.id === updated.id ? updated : o)),
    )
  }, [])

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Navbar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        health={health}
        session={session}
        onOpenAuth={() => {
          setPendingAction(null)
          setAuthModalOpen(true)
        }}
        onLogout={handleLogout}
        cartCount={cartCount}
        onOpenCart={() => setCartOpen(true)}
        pendingOrdersCount={pendingOrdersCount}
      />

      <main className="pb-12">
        {activeTab === 'shop' && (
          <CatalogPage
            products={products}
            loadingInventory={loadingInventory}
            inventoryError={inventoryError}
            health={health}
            onRefreshInventory={() => void refreshInventory()}
            onAddToCart={handleAddToCart}
            onOrderNow={handleOrderNow}
            onGoToOrders={() => setActiveTab('orders')}
            orderingSku={orderingSku}
          />
        )}

        {activeTab === 'orders' && (
          <OrdersPage
            session={session}
            orders={orders}
            loadingOrders={loadingOrders}
            ordersError={ordersError}
            selectedOrderId={selectedOrderId}
            onSelectOrder={setSelectedOrderId}
            onRefreshOrders={() => void refreshOrders()}
            onOrderUpdated={handleOrderUpdated}
            onInventoryShouldRefresh={() => void refreshInventory()}
            onOpenAuth={() => {
              setPendingAction(null)
              setAuthModalOpen(true)
            }}
            onQuickLogin={(email) => void handleQuickLogin(email)}
            onGoToShop={() => setActiveTab('shop')}
          />
        )}

        {activeTab === 'monitor' && (
          <SystemMonitorPage
            health={health}
            onRefreshHealth={() => void refreshHealth()}
          />
        )}
      </main>

      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cart}
        productsBySku={productsBySku}
        onUpdateQuantity={handleUpdateCartQuantity}
        onRemoveItem={handleRemoveCartItem}
        onClearCart={() => setCart([])}
        onPlaceOrder={handlePlaceCartOrder}
        placingOrder={placingOrder}
        signedInEmail={session?.customer.email ?? null}
      />

      <AuthModal
        open={authModalOpen}
        onClose={() => {
          setAuthModalOpen(false)
          setPendingAction(null)
        }}
        onAuthenticated={handleAuthenticated}
        subtitle={
          pendingAction
            ? 'Sign in to complete your order and track its live Kafka event flow.'
            : undefined
        }
      />

      {/* Toast stack */}
      {toasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`flex max-w-sm items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold shadow-lg ${
                toast.type === 'success'
                  ? 'border-emerald-200 bg-white text-emerald-800'
                  : toast.type === 'error'
                    ? 'border-rose-200 bg-white text-rose-800'
                    : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              {toast.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
              ) : toast.type === 'error' ? (
                <XCircle className="h-4 w-4 shrink-0 text-rose-500" />
              ) : (
                <Info className="h-4 w-4 shrink-0 text-sky-500" />
              )}
              <span>{toast.text}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
