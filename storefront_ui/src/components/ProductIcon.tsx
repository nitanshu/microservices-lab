import {
  Headphones,
  Keyboard,
  Laptop,
  Mic,
  Monitor,
  Mouse,
  Package,
  Usb,
  Video,
} from 'lucide-react'
import type { ProductIconKey } from '../types/api'

interface ProductIconProps {
  iconKey: ProductIconKey
  className?: string
}

export function ProductIcon({ iconKey, className = 'h-12 w-12' }: ProductIconProps) {
  switch (iconKey) {
    case 'keyboard':
      return <Keyboard className={className} strokeWidth={1.6} />
    case 'mouse':
      return <Mouse className={className} strokeWidth={1.6} />
    case 'monitor':
      return <Monitor className={className} strokeWidth={1.6} />
    case 'headphones':
      return <Headphones className={className} strokeWidth={1.6} />
    case 'webcam':
      return <Video className={className} strokeWidth={1.6} />
    case 'dock':
      return <Usb className={className} strokeWidth={1.6} />
    case 'stand':
      return <Laptop className={className} strokeWidth={1.6} />
    case 'mic':
      return <Mic className={className} strokeWidth={1.6} />
    default:
      return <Package className={className} strokeWidth={1.6} />
  }
}
