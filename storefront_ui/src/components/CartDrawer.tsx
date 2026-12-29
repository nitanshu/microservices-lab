import { AlertTriangle, Loader2, Minus, Plus, ShoppingCart, Trash2, X } from 'lucide-react'
import type { CartItem, CatalogProduct } from '../types/api'
import { formatINR } from '../utils/format'
import { ProductIcon } from './ProductIcon'

interface CartDrawerProps {
  open: boolean
  onClose: () => void
  items: CartItem[]
  productsBySku: Map<string, CatalogProduct>
  onUpdateQuantity: (sku: string, quantity: number) => void
  onRemoveItem: (sku: string) => void
  onClearCart: () => void
  onPlaceOrder: () => void
  placingOrder: boolean
  signedInEmail: string | null
}

export function CartDrawer({
  open,
  onClose,
  items,
  productsBySku,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onPlaceOrder,
  placingOrder,
  signedInEmail,
}: CartDrawerProps) {
  if (!open) return null

  const totalAmount = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0)
  const totalUnits = items.reduce((sum, item) => sum + item.quantity, 0)

  const hasOutOfStockWarning = items.some((item) => {
    const prod = productsBySku.get(item.sku)
    return (
      prod !== undefined &&
      prod.availableQuantity !== null &&
      item.quantity > prod.availableQuantity
    )
  })

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-5 w-5 text-indigo-600" />
            <h2 className="text-base font-bold text-slate-900">Your Cart</h2>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
              {totalUnits} {totalUnits === 1 ? 'item' : 'items'}
            </span>
          </div>
          <div className="flex items-center gap-1">
            {items.length > 0 && (
              <button
                type="button"
                onClick={onClearCart}
                className="rounded-lg px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-rose-600"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              aria-label="Close cart"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <ShoppingCart className="h-7 w-7" />
              </div>
              <h3 className="text-sm font-semibold text-slate-800">Your cart is empty</h3>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                Add products from the catalog to place an order and watch the live Kafka event flow across all three services.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item) => {
                const product = productsBySku.get(item.sku)
                const available = product?.availableQuantity
                const exceedsStock = available !== null && available !== undefined && item.quantity > available

                return (
                  <div
                    key={item.sku}
                    className={`rounded-xl border p-3 ${
                      exceedsStock
                        ? 'border-amber-200 bg-amber-50/50'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white ${item.accentGradient}`}
                      >
                        <ProductIcon iconKey={item.iconKey} className="h-6 w-6" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h4 className="truncate text-sm font-semibold text-slate-900">
                              {item.name}
                            </h4>
                            <div className="flex items-center gap-2 text-[11px] text-slate-500">
                              <span className="font-mono font-medium">{item.sku}</span>
                              {available !== null && available !== undefined && (
                                <span>• {available} available</span>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.sku)}
                            className="rounded p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                            aria-label={`Remove ${item.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="mt-2.5 flex items-center justify-between">
                          <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white">
                            <button
                              type="button"
                              onClick={() => onUpdateQuantity(item.sku, item.quantity - 1)}
                              className="p-1.5 text-slate-600 transition hover:bg-slate-100"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="w-8 text-center text-xs font-semibold text-slate-900">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => onUpdateQuantity(item.sku, item.quantity + 1)}
                              className="p-1.5 text-slate-600 transition hover:bg-slate-100"
                              aria-label="Increase quantity"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="text-sm font-bold text-slate-900">
                            {formatINR(item.unitPrice * item.quantity)}
                          </div>
                        </div>
                      </div>
                    </div>

                    {exceedsStock && (
                      <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-100/70 px-2.5 py-1.5 text-[11px] font-medium text-amber-800">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          Qty ({item.quantity}) exceeds live stock ({available}). Placing this order will trigger the Kafka{' '}
                          <code className="font-mono">inventory.out_of_stock</code> →{' '}
                          <code className="font-mono">order.failed</code> flow.
                        </span>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-slate-200 bg-slate-50 p-5">
            {hasOutOfStockWarning && (
              <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                One or more items exceed available stock — great for testing the asynchronous failure path in{' '}
                <strong>Orders &amp; Flow</strong>.
              </div>
            )}

            <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
              <span>Customer</span>
              <span className="font-medium text-slate-700">
                {signedInEmail ?? 'Sign in required at checkout'}
              </span>
            </div>
            <div className="mb-4 flex items-center justify-between text-base font-bold text-slate-900">
              <span>Order Total</span>
              <span>{formatINR(totalAmount)}</span>
            </div>

            <button
              type="button"
              disabled={placingOrder}
              onClick={onPlaceOrder}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {placingOrder && <Loader2 className="h-4 w-4 animate-spin" />}
              {signedInEmail ? 'Place Order & Track Flow' : 'Sign In to Place Order'}
            </button>
          </div>
        )}
      </aside>
    </div>
  )
}
