import type { MenuItem } from '../../models/MenuItem'
import type { CustomerMenuTab } from '../../models/QrOrdering'

export function slugFromPlaceName(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'place'
}

export function generatePayCode(existingUnpaidCodes: string[]): string {
  const used = new Set(existingUnpaidCodes)
  if (used.size >= 10000) {
    throw new Error('No unused pay codes left')
  }
  for (let attempt = 0; attempt < 20000; attempt += 1) {
    const code = String(Math.floor(Math.random() * 10000)).padStart(4, '0')
    if (!used.has(code)) return code
  }
  for (let n = 0; n < 10000; n += 1) {
    const code = String(n).padStart(4, '0')
    if (!used.has(code)) return code
  }
  throw new Error('No unused pay codes left')
}

function normalizedName(name: string): string {
  return name.trim().toLowerCase()
}

export function needsTakeOutBox(item: Pick<MenuItem, 'name' | 'category'>): boolean {
  const name = normalizedName(item.name)
  if (name === 'solo fries' || name === 'solo fries with drinks') return false
  if (item.category === 'Drink') return false
  return name.includes('burger') || name.includes('fries')
}

export function takeOutBoxCount(
  items: Array<Pick<MenuItem, 'name' | 'category'>>,
  fulfillment: 'dine_in' | 'take_out'
): number {
  if (fulfillment !== 'take_out') return 0
  return items.filter(needsTakeOutBox).length
}

export function customerMenuTab(item: Pick<MenuItem, 'name' | 'category'>): CustomerMenuTab {
  if (item.category === 'Drink') return 'drinks'
  const name = normalizedName(item.name)
  if (name.includes('meal') || item.category === 'Combo') return 'meals'
  if (name.includes('burger')) return 'burgers'
  return 'meals'
}

export function customerNeedsSpicyChoice(item: Pick<MenuItem, 'name' | 'has_spicy'>): boolean {
  return Boolean(item.has_spicy) || normalizedName(item.name).includes('burger')
}

export function formatPayCodeLabel(payCode: string | null): string {
  return payCode ? `Pay code ${payCode}` : 'no pay code'
}

export function formatWaitingNumberLabel(orderNumber: number | null): string {
  return orderNumber == null ? 'after paid' : String(orderNumber)
}

export const CUSTOMER_MOBILE_MAX_WIDTH = 430
export const CUSTOMER_MOBILE_MIN_WIDTH = 320

export function customerMobileViewport(screenWidth?: number): string {
  const raw = Number(screenWidth)
  const width = Math.min(
    CUSTOMER_MOBILE_MAX_WIDTH,
    Math.max(
      CUSTOMER_MOBILE_MIN_WIDTH,
      Math.round(Number.isFinite(raw) && raw > 0 ? raw : CUSTOMER_MOBILE_MAX_WIDTH)
    )
  )
  return `width=${width}, initial-scale=1, maximum-scale=1, viewport-fit=cover`
}

export function createQrId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}
