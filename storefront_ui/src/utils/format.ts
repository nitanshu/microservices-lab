export const SEEDED_CUSTOMERS = [
  { name: 'Rahul Sharma', email: 'rahul@example.com' },
  { name: 'Priya Nair', email: 'priya@example.com' },
] as const

export function formatINR(value: number | string): string {
  const numeric = typeof value === 'string' ? Number.parseFloat(value) : value
  if (Number.isNaN(numeric)) return '₹0'
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: numeric % 1 === 0 ? 0 : 2,
  }).format(numeric)
}

export function formatTimestamp(value: string | null | undefined): string {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(date)
}

export function formatRelativeTime(value: string | null | undefined): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000)
  if (diffSec < 5) return 'just now'
  if (diffSec < 60) return `${diffSec}s ago`
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  return `${Math.floor(diffHours / 24)}d ago`
}

export function getOrderStatusStyle(status: string): {
  label: string
  badgeClass: string
  dotClass: string
} {
  switch (status) {
    case 'confirmed':
      return {
        label: 'Confirmed',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        dotClass: 'bg-emerald-500',
      }
    case 'pending_inventory':
      return {
        label: 'Pending Inventory',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
        dotClass: 'bg-amber-500 animate-pulse',
      }
    case 'cancelled_out_of_stock':
      return {
        label: 'Out of Stock',
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
        dotClass: 'bg-rose-500',
      }
    default:
      return {
        label: status.replaceAll('_', ' '),
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
        dotClass: 'bg-slate-500',
      }
  }
}
