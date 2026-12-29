export interface Customer {
  id: number
  name: string
  email: string
  created_at?: string
  updated_at?: string
}

export interface AuthSession {
  token: string
  customer: Customer
}

export type OrderStatus =
  | 'pending_inventory'
  | 'confirmed'
  | 'cancelled_out_of_stock'
  | string

export interface OrderItem {
  id: number
  order_id: number
  sku: string
  quantity: number
  unit_price: string | number
  created_at?: string
  updated_at?: string
}

export interface Order {
  id: number
  customer_id: number
  order_number: string
  status: OrderStatus
  total_amount: string | number
  created_at: string
  updated_at: string
  order_items: OrderItem[]
}

export interface InventoryItem {
  id: number
  sku: string
  warehouse_code: string
  available_quantity: number
  reserved_quantity: number
  status: string
  created_at?: string
  updated_at?: string
}

export interface InventoryReservation {
  id: number
  order_number: string
  sku: string
  quantity: number
  status: string
  expires_at: string | null
  created_at: string
  updated_at: string
}

export interface NotificationRecord {
  id: number
  recipient_id: string | null
  recipient_contact: string | null
  event_type: string
  source_service: string
  subject_type: string
  subject_id: string
  channel: string
  title: string
  body: string
  metadata: Record<string, unknown>
  status: 'pending' | 'sent' | string
  idempotency_key: string | null
  created_at: string
  updated_at: string
}

export type ProductCategory =
  | 'All'
  | 'Keyboards & Mice'
  | 'Displays'
  | 'Audio'
  | 'Desk & Docks'

export type ProductIconKey =
  | 'keyboard'
  | 'mouse'
  | 'monitor'
  | 'headphones'
  | 'webcam'
  | 'dock'
  | 'stand'
  | 'mic'
  | 'package'

export interface CatalogProductMeta {
  sku: string
  name: string
  subtitle: string
  category: Exclude<ProductCategory, 'All'>
  description: string
  specs: string[]
  price: number
  accentGradient: string
  iconKey: ProductIconKey
}

export interface CatalogProduct extends CatalogProductMeta {
  inventoryId: number | null
  warehouseCode: string
  availableQuantity: number | null
  reservedQuantity: number | null
  inventoryStatus: string
  inDatabase: boolean
}

export interface CartItem {
  sku: string
  name: string
  category: Exclude<ProductCategory, 'All'>
  unitPrice: number
  quantity: number
  accentGradient: string
  iconKey: ProductIconKey
}

export type ServiceName = 'order_api' | 'inventory_service' | 'notification_service'

export interface ServiceHealth {
  name: ServiceName
  label: string
  port: number
  online: boolean
  checkedAt: string
}

export type ServiceHealthState = Record<ServiceName, ServiceHealth>

export type AppTab = 'shop' | 'orders' | 'monitor'

export interface ToastMessage {
  id: string
  type: 'success' | 'error' | 'info'
  text: string
}
