import { useMemo, useState } from 'react'
import {
  AlertCircle,
  ArrowRight,
  Box,
  CheckCircle2,
  GitBranch,
  Minus,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Warehouse,
  Zap,
} from 'lucide-react'
import { PRODUCT_CATEGORIES } from '../data/catalog'
import type {
  CatalogProduct,
  ProductCategory,
  ServiceHealthState,
} from '../types/api'
import { formatINR } from '../utils/format'
import { ProductIcon } from './ProductIcon'

type StockFilter = 'all' | 'in_stock' | 'low_stock' | 'out_of_stock'

interface CatalogPageProps {
  products: CatalogProduct[]
  loadingInventory: boolean
  inventoryError: string | null
  health: ServiceHealthState | null
  onRefreshInventory: () => void
  onAddToCart: (product: CatalogProduct, quantity: number) => void
  onOrderNow: (product: CatalogProduct, quantity: number) => void
  onGoToOrders: () => void
  orderingSku: string | null
}

export function CatalogPage({
  products,
  loadingInventory,
  inventoryError,
  health,
  onRefreshInventory,
  onAddToCart,
  onOrderNow,
  onGoToOrders,
  orderingSku,
}: CatalogPageProps) {
  const [category, setCategory] = useState<ProductCategory>('All')
  const [search, setSearch] = useState('')
  const [stockFilter, setStockFilter] = useState<StockFilter>('all')
  const [quantities, setQuantities] = useState<Record<string, number>>({})

  const getQty = (sku: string) => quantities[sku] ?? 1
  const setQty = (sku: string, next: number) => {
    setQuantities((prev) => ({ ...prev, [sku]: Math.max(1, Math.min(99, next)) }))
  }

  const metrics = useMemo(() => {
    const seeded = products.filter((p) => p.inDatabase)
    const totalAvailable = seeded.reduce((sum, p) => sum + (p.availableQuantity ?? 0), 0)
    const inStockCount = seeded.filter((p) => (p.availableQuantity ?? 0) > 0).length
    const outOfStockCount = seeded.filter((p) => (p.availableQuantity ?? 0) === 0).length
    return {
      totalSkus: products.length,
      seededCount: seeded.length,
      totalAvailable,
      inStockCount,
      outOfStockCount,
    }
  }, [products])

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase()
    return products.filter((product) => {
      if (category !== 'All' && product.category !== category) return false

      if (stockFilter === 'in_stock' && (product.availableQuantity ?? 0) <= 0) return false
      if (
        stockFilter === 'low_stock' &&
        ((product.availableQuantity ?? 0) <= 0 || (product.availableQuantity ?? 0) > 5)
      ) {
        return false
      }
      if (stockFilter === 'out_of_stock' && product.availableQuantity !== 0) return false

      if (!query) return true
      return (
        product.name.toLowerCase().includes(query) ||
        product.sku.toLowerCase().includes(query) ||
        product.description.toLowerCase().includes(query) ||
        product.category.toLowerCase().includes(query) ||
        product.warehouseCode.toLowerCase().includes(query)
      )
    })
  }, [products, category, search, stockFilter])

  const offlineServices = health
    ? [health.order_api, health.inventory_service, health.notification_service].filter(
        (s) => !s.online,
      )
    : []

  const unseededCount = products.filter((p) => !p.inDatabase).length

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 px-6 py-8 text-white shadow-lg sm:px-8 sm:py-10">
        <div className="relative z-10 flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-3 py-1 text-xs font-medium text-indigo-200">
              <GitBranch className="h-3.5 w-3.5" />
              Event-Driven Storefront • Kafka + Rails 8.1
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-4xl">
              Developer Gear, Wired to Live Microservices
            </h1>
            <p className="mt-2.5 text-sm leading-relaxed text-slate-300 sm:text-base">
              Place an order on any item and watch{' '}
              <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-sky-200">
                order_api
              </code>
              ,{' '}
              <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-emerald-200">
                inventory_service
              </code>
              , and{' '}
              <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-violet-200">
                notification_service
              </code>{' '}
              coordinate over Kafka topics in real time.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onGoToOrders}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 transition hover:bg-indigo-50"
              >
                Watch Orders &amp; Event Flow
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onRefreshInventory}
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-white/20"
              >
                <RefreshCw className={`h-4 w-4 ${loadingInventory ? 'animate-spin' : ''}`} />
                Refresh Live Stock
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 sm:min-w-[330px]">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-xs">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                Catalog SKUs
              </div>
              <div className="mt-1 text-2xl font-bold">{metrics.totalSkus}</div>
              <div className="mt-0.5 text-[11px] text-slate-400">
                {metrics.inStockCount} in stock
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-xs">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                Units Live
              </div>
              <div className="mt-1 text-2xl font-bold text-emerald-300">
                {metrics.totalAvailable}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400">across warehouses</div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5 backdrop-blur-xs">
              <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
                OOS Test
              </div>
              <div className="mt-1 text-2xl font-bold text-rose-300">
                {metrics.outOfStockCount}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-400">0-stock SKUs</div>
            </div>
          </div>
        </div>
      </section>

      {/* Non-blocking service connectivity / seed banner */}
      {(inventoryError || offlineServices.length > 0) && (
        <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">
                {offlineServices.length > 0
                  ? `Backend offline: ${offlineServices.map((s) => `${s.label} (:${s.port})`).join(', ')}`
                  : 'Unable to fetch live inventory'}
              </div>
              <p className="mt-1 text-xs text-amber-800">
                {inventoryError ??
                  'Start the Rails servers (and Karafka/Sidekiq) to place orders and observe real-time events.'}
              </p>
              <div className="mt-2 flex flex-wrap gap-2 font-mono text-[11px]">
                <code className="rounded bg-amber-100 px-2 py-1 text-amber-950">
                  cd order_api && bundle exec rails s -p 3000
                </code>
                <code className="rounded bg-amber-100 px-2 py-1 text-amber-950">
                  cd inventory_service && bundle exec rails s -p 3002
                </code>
                <code className="rounded bg-amber-100 px-2 py-1 text-amber-950">
                  cd notification_service && bundle exec rails s -p 3001
                </code>
              </div>
            </div>
          </div>
        </div>
      )}

      {!inventoryError && unseededCount > 0 && metrics.seededCount > 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs text-sky-800">
          <span>
            {unseededCount} additional catalog items aren&apos;t seeded in{' '}
            <code className="font-mono font-semibold">inventory_service</code> yet.
          </span>
          <code className="rounded bg-sky-100 px-2 py-0.5 font-mono text-sky-950">
            cd inventory_service && bundle exec rails db:seed
          </code>
        </div>
      )}

      {/* Filters Toolbar */}
      <section className="mt-6 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {PRODUCT_CATEGORIES.map((cat) => {
            const active = category === cat
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            )
          })}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, SKU, warehouse..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:bg-white focus:ring-2 focus:ring-indigo-100 sm:w-64"
            />
          </div>

          <select
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value as StockFilter)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 outline-none transition focus:border-indigo-400 focus:bg-white"
            aria-label="Filter by stock status"
          >
            <option value="all">All Stock Levels</option>
            <option value="in_stock">In Stock</option>
            <option value="low_stock">Low Stock (≤ 5)</option>
            <option value="out_of_stock">Out of Stock (0)</option>
          </select>
        </div>
      </section>

      {/* Product Grid */}
      <section className="mt-6">
        {filteredProducts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
            <Box className="mx-auto h-10 w-10 text-slate-300" />
            <h3 className="mt-3 text-sm font-semibold text-slate-800">
              No matching products
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Try clearing your search or selecting a different category filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setCategory('All')
                setSearch('')
                setStockFilter('all')
              }}
              className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredProducts.map((product) => {
              const qty = getQty(product.sku)
              const avail = product.availableQuantity
              const isOutOfStock = avail === 0
              const isLowStock = avail !== null && avail > 0 && avail <= 5
              const isOrdering = orderingSku === product.sku

              return (
                <article
                  key={product.sku}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md"
                >
                  {/* Visual Header */}
                  <div
                    className={`relative flex h-40 items-center justify-center bg-gradient-to-br p-5 text-white ${product.accentGradient}`}
                  >
                    <ProductIcon
                      iconKey={product.iconKey}
                      className="h-16 w-16 drop-shadow-md transition duration-300 group-hover:scale-110"
                    />
                    <span className="absolute left-3 top-3 rounded-full bg-black/25 px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-xs">
                      {product.category}
                    </span>
                    <span className="absolute right-3 top-3 rounded-full bg-white/90 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-900 shadow-xs">
                      {product.sku}
                    </span>
                    <span className="absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full bg-black/25 px-2 py-0.5 text-[10px] font-medium text-white/95 backdrop-blur-xs">
                      <Warehouse className="h-3 w-3" />
                      {product.warehouseCode}
                    </span>

                    {/* Live Stock Pill */}
                    {product.inDatabase && avail !== null ? (
                      <span
                        className={`absolute bottom-3 right-3 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold shadow-xs ${
                          isOutOfStock
                            ? 'bg-rose-600 text-white'
                            : isLowStock
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-emerald-500 text-white'
                        }`}
                      >
                        {isOutOfStock ? 'Out of Stock' : `${avail} left`}
                      </span>
                    ) : (
                      <span className="absolute bottom-3 right-3 rounded-full bg-slate-900/60 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                        {health?.inventory_service.online ? 'Not seeded' : 'Offline'}
                      </span>
                    )}
                  </div>

                  {/* Body */}
                  <div className="flex flex-1 flex-col p-4">
                    <div>
                      <h3 className="text-base font-bold leading-snug text-slate-900">
                        {product.name}
                      </h3>
                      <p className="text-xs font-medium text-indigo-600">
                        {product.subtitle}
                      </p>
                      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-600">
                        {product.description}
                      </p>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {product.specs.map((spec) => (
                        <span
                          key={spec}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600"
                        >
                          {spec}
                        </span>
                      ))}
                    </div>

                    {product.inDatabase && (
                      <div className="mt-3 flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                        <span>
                          Available:{' '}
                          <strong className="text-slate-900">
                            {product.availableQuantity}
                          </strong>
                        </span>
                        <span>
                          Reserved:{' '}
                          <strong className="text-slate-900">
                            {product.reservedQuantity}
                          </strong>
                        </span>
                      </div>
                    )}

                    <div className="mt-auto pt-4">
                      <div className="mb-3 flex items-center justify-between">
                        <div>
                          <div className="text-lg font-extrabold tracking-tight text-slate-900">
                            {formatINR(product.price)}
                          </div>
                        </div>

                        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white">
                          <button
                            type="button"
                            onClick={() => setQty(product.sku, qty - 1)}
                            className="p-1.5 text-slate-600 transition hover:bg-slate-100"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-7 text-center text-xs font-bold text-slate-900">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => setQty(product.sku, qty + 1)}
                            className="p-1.5 text-slate-600 transition hover:bg-slate-100"
                            aria-label="Increase quantity"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={() => onAddToCart(product, qty)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                        >
                          <ShoppingCart className="h-3.5 w-3.5" />
                          Add to Cart
                        </button>
                        <button
                          type="button"
                          disabled={isOrdering}
                          onClick={() => onOrderNow(product, qty)}
                          className={`flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-white transition disabled:opacity-60 ${
                            isOutOfStock
                              ? 'bg-rose-600 hover:bg-rose-700'
                              : 'bg-indigo-600 hover:bg-indigo-700'
                          }`}
                        >
                          {isOutOfStock ? (
                            <Zap className="h-3.5 w-3.5" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          {isOrdering
                            ? 'Placing Order...'
                            : isOutOfStock
                              ? 'Test Out-of-Stock Flow'
                              : 'Order Now'}
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
