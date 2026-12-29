import type {
  CatalogProduct,
  CatalogProductMeta,
  InventoryItem,
  ProductCategory,
} from '../types/api'

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  'All',
  'Keyboards & Mice',
  'Displays',
  'Audio',
  'Desk & Docks',
]

export const CATALOG_PRODUCTS: CatalogProductMeta[] = [
  {
    sku: 'KB-101',
    name: 'Apex Mechanical Keyboard',
    subtitle: '75% Tactile Hot-Swap',
    category: 'Keyboards & Mice',
    description:
      'CNC aluminum wireless keyboard with gasket-mounted tactile switches, PBT keycaps, and tri-mode USB-C / Bluetooth connectivity.',
    specs: ['75% Layout', 'Hot-Swap Switches', 'USB-C & BT 5.3'],
    price: 4500,
    accentGradient: 'from-indigo-600 via-blue-600 to-sky-500',
    iconKey: 'keyboard',
  },
  {
    sku: 'MS-202',
    name: 'Stride Wireless Mouse',
    subtitle: 'Ultra-Light Ergonomic',
    category: 'Keyboards & Mice',
    description:
      'Precision 26,000 DPI optical mouse sculpted for all-day engineering work with silent clicks and 90-hour battery life.',
    specs: ['63g Weight', '26K DPI Sensor', '90h Battery'],
    price: 1200,
    accentGradient: 'from-violet-600 via-purple-600 to-fuchsia-500',
    iconKey: 'mouse',
  },
  {
    sku: 'MN-303',
    name: 'Clarity 27" 4K Monitor',
    subtitle: 'IPS Black Color-Accurate',
    category: 'Displays',
    description:
      'Borderless 4K UHD studio monitor with 98% DCI-P3 coverage, 90W single-cable USB-C charging, and hardware low-blue-light filter.',
    specs: ['27" 4K IPS', '90W USB-C PD', '98% DCI-P3'],
    price: 18500,
    accentGradient: 'from-rose-600 via-red-500 to-orange-500',
    iconKey: 'monitor',
  },
  {
    sku: 'HD-404',
    name: 'Aura ANC Studio Headset',
    subtitle: 'Hybrid Noise Cancelling',
    category: 'Audio',
    description:
      'Over-ear wireless headphones with adaptive active noise cancellation, multipoint laptop/phone pairing, and beamforming voice mics.',
    specs: ['40mm Drivers', 'Multipoint BT', '45h ANC Play'],
    price: 5800,
    accentGradient: 'from-emerald-600 via-teal-600 to-cyan-500',
    iconKey: 'headphones',
  },
  {
    sku: 'WC-505',
    name: 'Frame 4K Pro Webcam',
    subtitle: 'Sony Sensor Auto-Focus',
    category: 'Displays',
    description:
      'Sharp low-light 4K conferencing webcam with dual noise-reducing microphones, magnetic privacy shutter, and desk clip mount.',
    specs: ['4K @ 30fps', 'Auto-Focus', 'Privacy Shutter'],
    price: 3400,
    accentGradient: 'from-sky-600 via-cyan-600 to-teal-500',
    iconKey: 'webcam',
  },
  {
    sku: 'DK-606',
    name: 'HubX 11-in-1 USB-C Dock',
    subtitle: 'Dual 4K Display Docking',
    category: 'Desk & Docks',
    description:
      'Single-cable Thunderbolt-compatible hub featuring dual HDMI 2.1, Gigabit Ethernet, SD 4.0 reader, and 100W pass-through power.',
    specs: ['Dual 4K60', '100W PD', '1Gbps Ethernet'],
    price: 4200,
    accentGradient: 'from-amber-600 via-orange-500 to-yellow-500',
    iconKey: 'dock',
  },
  {
    sku: 'ST-707',
    name: 'Arc Aluminum Laptop Stand',
    subtitle: 'Ventilated Adjustable Riser',
    category: 'Desk & Docks',
    description:
      'Machined anodized aluminum riser that elevates laptops to ergonomic eye height with silicone grip pads and cable pass-through.',
    specs: ['Fits 11"–17"', 'Anodized Alloy', 'Foldable Frame'],
    price: 1650,
    accentGradient: 'from-slate-700 via-slate-600 to-zinc-500',
    iconKey: 'stand',
  },
  {
    sku: 'MC-808',
    name: 'Pulse USB Condenser Mic',
    subtitle: 'Cardioid Studio Capture',
    category: 'Audio',
    description:
      'Plug-and-play desktop condenser microphone with instant tap-to-mute, real-time headphone monitoring, and shock-mounted base.',
    specs: ['24-bit/96kHz', 'Tap-to-Mute', 'Zero-Latency'],
    price: 3900,
    accentGradient: 'from-pink-600 via-rose-500 to-red-400',
    iconKey: 'mic',
  },
]

const CATALOG_BY_SKU = new Map(CATALOG_PRODUCTS.map((item) => [item.sku, item]))

export function getCatalogMeta(sku: string): CatalogProductMeta | undefined {
  return CATALOG_BY_SKU.get(sku)
}

export function mergeCatalogWithInventory(inventoryItems: InventoryItem[]): CatalogProduct[] {
  const inventoryBySku = new Map(inventoryItems.map((item) => [item.sku, item]))
  const merged: CatalogProduct[] = []

  for (const meta of CATALOG_PRODUCTS) {
    const inv = inventoryBySku.get(meta.sku)
    merged.push({
      ...meta,
      inventoryId: inv?.id ?? null,
      warehouseCode: inv?.warehouse_code ?? 'NOT-SEEDED',
      availableQuantity: inv ? inv.available_quantity : null,
      reservedQuantity: inv ? inv.reserved_quantity : null,
      inventoryStatus: inv?.status ?? 'unseeded',
      inDatabase: Boolean(inv),
    })
  }

  for (const inv of inventoryItems) {
    if (!CATALOG_BY_SKU.has(inv.sku)) {
      merged.push({
        sku: inv.sku,
        name: `Catalog Item ${inv.sku}`,
        subtitle: `Warehouse ${inv.warehouse_code}`,
        category: 'Desk & Docks',
        description: 'Live inventory SKU returned directly from inventory_service.',
        specs: [`Warehouse: ${inv.warehouse_code}`, `Status: ${inv.status}`],
        price: 1000,
        accentGradient: 'from-slate-600 via-slate-500 to-sky-500',
        iconKey: 'package',
        inventoryId: inv.id,
        warehouseCode: inv.warehouse_code,
        availableQuantity: inv.available_quantity,
        reservedQuantity: inv.reserved_quantity,
        inventoryStatus: inv.status,
        inDatabase: true,
      })
    }
  }

  return merged
}
