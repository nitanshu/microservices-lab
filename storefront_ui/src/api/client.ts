import type {
  AuthSession,
  Customer,
  InventoryItem,
  InventoryReservation,
  NotificationRecord,
  Order,
  ServiceHealthState,
} from '../types/api'

const ORDER_API_BASE = '/api/order'
const INVENTORY_API_BASE = '/api/inventory'
const NOTIFICATION_API_BASE = '/api/notification'

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as {
      error?: string
      errors?: string[]
      message?: string
    }
    if (Array.isArray(data.errors) && data.errors.length > 0) {
      return data.errors.join(', ')
    }
    if (data.error) return data.error
    if (data.message) return data.message
  } catch {
    // Non-JSON response body (e.g., proxy connection refused)
  }
  if (response.status >= 502 && response.status <= 504) {
    return 'Service is unreachable. Make sure the Rails server is running.'
  }
  return `Request failed with status ${response.status}`
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  if (init?.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  let response: Response
  try {
    response = await fetch(url, { ...init, headers })
  } catch {
    throw new ApiError('Network error — unable to reach backend service.', 0)
  }

  if (!response.ok) {
    throw new ApiError(await parseErrorMessage(response), response.status)
  }

  return (await response.json()) as T
}

async function pingService(url: string): Promise<boolean> {
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 2500)
  try {
    const response = await fetch(url, { signal: controller.signal })
    return response.ok
  } catch {
    return false
  } finally {
    window.clearTimeout(timeout)
  }
}

export async function checkServicesHealth(): Promise<ServiceHealthState> {
  const checkedAt = new Date().toISOString()
  const [orderOnline, inventoryOnline, notificationOnline] = await Promise.all([
    pingService(`${ORDER_API_BASE}/up`),
    pingService(`${INVENTORY_API_BASE}/up`),
    pingService(`${NOTIFICATION_API_BASE}/up`),
  ])

  return {
    order_api: {
      name: 'order_api',
      label: 'order_api',
      port: 3000,
      online: orderOnline,
      checkedAt,
    },
    inventory_service: {
      name: 'inventory_service',
      label: 'inventory',
      port: 3002,
      online: inventoryOnline,
      checkedAt,
    },
    notification_service: {
      name: 'notification_service',
      label: 'notifications',
      port: 3001,
      online: notificationOnline,
      checkedAt,
    },
  }
}

export async function loginWithEmail(email: string): Promise<AuthSession> {
  const normalizedEmail = email.trim().toLowerCase()
  const tokenRes = await requestJson<{ token: string; customer_id: number }>(
    `${ORDER_API_BASE}/auth/token`,
    {
      method: 'POST',
      body: JSON.stringify({ email: normalizedEmail }),
    },
  )

  const customer = await requestJson<Customer>(
    `${ORDER_API_BASE}/customers/${tokenRes.customer_id}`,
  )

  return {
    token: tokenRes.token,
    customer,
  }
}

export async function registerCustomer(name: string, email: string): Promise<AuthSession> {
  const normalizedEmail = email.trim().toLowerCase()
  const customer = await requestJson<Customer>(`${ORDER_API_BASE}/customers`, {
    method: 'POST',
    body: JSON.stringify({ name: name.trim(), email: normalizedEmail }),
  })

  const tokenRes = await requestJson<{ token: string; customer_id: number }>(
    `${ORDER_API_BASE}/auth/token`,
    {
      method: 'POST',
      body: JSON.stringify({ email: customer.email }),
    },
  )

  return {
    token: tokenRes.token,
    customer,
  }
}

export function fetchOrders(token: string): Promise<Order[]> {
  return requestJson<Order[]>(`${ORDER_API_BASE}/orders`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export function fetchOrder(token: string, orderId: number): Promise<Order> {
  return requestJson<Order>(`${ORDER_API_BASE}/orders/${orderId}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
}

export interface CreateOrderLineItem {
  sku: string
  quantity: number
  unit_price: number
}

export function createOrder(token: string, items: CreateOrderLineItem[]): Promise<Order> {
  return requestJson<Order>(`${ORDER_API_BASE}/orders`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ items }),
  })
}

export function fetchInventoryItems(): Promise<InventoryItem[]> {
  return requestJson<InventoryItem[]>(`${INVENTORY_API_BASE}/inventory_items`)
}

export function fetchInventoryReservations(
  orderNumber?: string,
): Promise<InventoryReservation[]> {
  const query = orderNumber
    ? `?order_number=${encodeURIComponent(orderNumber)}`
    : ''
  return requestJson<InventoryReservation[]>(
    `${INVENTORY_API_BASE}/inventory_reservations${query}`,
  )
}

export function fetchNotifications(): Promise<NotificationRecord[]> {
  return requestJson<NotificationRecord[]>(`${NOTIFICATION_API_BASE}/notifications`)
}
