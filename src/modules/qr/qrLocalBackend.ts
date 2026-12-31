import type { MenuItem } from '../../models/MenuItem'
import type { CreateQrOrderInput, CustomerTicket, QrPlace } from '../../models/QrOrdering'
import type { Order } from '../../models/Order'
import { createQrId, generatePayCode, slugFromPlaceName } from './qrOrderingUtils'

const MENU: MenuItem[] = [
  { id: 'ib', name: 'Island Burger', price: 150, category: 'Snack', is_active: true, has_spicy: true },
  { id: 'cb', name: 'Cheese Burger', price: 140, category: 'Snack', is_active: true, has_spicy: true },
  { id: 'bm', name: 'Burger Meal', price: 180, category: 'Combo', is_active: true, has_spicy: true },
  { id: 'gf', name: 'Group Fries', price: 99, category: 'Side', is_active: true },
  { id: 'sf', name: 'Solo Fries', price: 49, category: 'Side', is_active: true },
  { id: 'cp', name: 'Chicken Poppers', price: 130, category: 'Snack', is_active: true },
  { id: 'na', name: 'Nachos', price: 140, category: 'Snack', is_active: true },
  { id: 'it', name: 'Iced Tea', price: 45, category: 'Drink', is_active: true },
  { id: 'lm', name: 'Lemonade', price: 50, category: 'Drink', is_active: true }
]

type LocalPlace = QrPlace
type LocalTicket = CustomerTicket & { id: string; proof_name?: string | null }

const places: LocalPlace[] = [
  { id: 'cart', name: 'Cart', slug: 'cart', is_active: true },
  { id: 'nf', name: 'N&F Guesthouse', slug: 'nf-guesthouse', is_active: true }
]

const tickets = new Map<string, LocalTicket>()
let nextNumber = 12848
let gcashQr: string | null = null
let storeOpen = false
const STORAGE_KEY = 'si-qr-local-backend'

function unpaidCodes(): string[] {
  return [...tickets.values()]
    .filter((ticket) => ticket.payment_status !== 'paid' && ticket.status !== 'cancelled' && ticket.pay_code)
    .map((ticket) => ticket.pay_code as string)
}

function persist() {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify({
      places,
      tickets: [...tickets.entries()],
      nextNumber,
      gcashQr,
      storeOpen
    }))
  } catch {
    // Ignore storage failures in private mode.
  }
}

function hydrate() {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY)
    if (!raw) return
    const data = JSON.parse(raw) as {
      places?: LocalPlace[]
      tickets?: Array<[string, LocalTicket]>
      nextNumber?: number
      gcashQr?: string | null
      storeOpen?: boolean
    }
    if (data.places) {
      places.splice(0, places.length, ...data.places)
    }
    tickets.clear()
    for (const [token, ticket] of data.tickets || []) tickets.set(token, ticket)
    if (typeof data.nextNumber === 'number') nextNumber = data.nextNumber
    gcashQr = data.gcashQr ?? null
    if (typeof data.storeOpen === 'boolean') storeOpen = data.storeOpen
  } catch {
    // Keep the in-memory state if storage is unreadable.
  }
}

export const qrLocalBackend = {
  isEnabled(): boolean {
    return import.meta.env.DEV || import.meta.env.MODE === 'test'
  },

  reloadFromStorage() {
    tickets.clear()
    hydrate()
  },

  setStoreOpen(open: boolean) {
    hydrate()
    storeOpen = open
    persist()
  },

  getPlace(slug: string): (QrPlace & { store_open: boolean }) | null {
    hydrate()
    const place = places.find((row) => row.slug === slug && row.is_active)
    if (!place) return null
    return { ...place, store_open: storeOpen }
  },

  listTicketItems(orderId: string) {
    hydrate()
    const ticket = [...tickets.values()].find((row) => row.id === orderId)
    if (!ticket) return []
    return ticket.items.map((item, index) => ({
      id: `${ticket.id}-${index}`,
      order_id: ticket.id,
      quantity: item.quantity,
      subtotal: item.subtotal ?? item.price * item.quantity,
      created_at: null,
      created_by: null,
      menu_id: item.menu_id ?? null,
      is_spicy: item.is_spicy,
      fries_option: 'plain' as const,
      drink_option: 'iced_tea' as const,
      name: item.name,
      note: item.note?.trim() ? item.note.trim().slice(0, 80) : null
    }))
  },

  applyUnpaidAdjustments(id: string, totalAmount: number, discountId: string | null) {
    hydrate()
    const ticket = [...tickets.values()].find((row) => row.id === id)
    if (!ticket || ticket.payment_status === 'paid' || ticket.status === 'cancelled') return
    ticket.total_amount = totalAmount
    persist()
    void discountId
  },

  getMenu(): MenuItem[] {
    return MENU
  },

  listPlaces(): QrPlace[] {
    hydrate()
    return places.filter((place) => place.is_active)
  },

  addPlace(name: string): QrPlace {
    hydrate()
    const place = { id: createQrId(), name, slug: slugFromPlaceName(name), is_active: true }
    places.push(place)
    persist()
    return place
  },

  renamePlace(id: string, name: string): QrPlace {
    hydrate()
    const place = places.find((row) => row.id === id)
    if (!place) throw new Error('Place not found')
    place.name = name
    persist()
    return place
  },

  deletePlace(id: string) {
    hydrate()
    const place = places.find((row) => row.id === id)
    if (place) place.is_active = false
    persist()
  },

  getGcashQrUrl(): string | null {
    hydrate()
    return gcashQr
  },

  saveGcashQr(url: string) {
    hydrate()
    gcashQr = url
    persist()
  },

  createOrder(input: CreateQrOrderInput): CustomerTicket {
    hydrate()
    const place = this.getPlace(input.slug)
    if (!place) throw new Error('QR is not available')
    if (!place.store_open) throw new Error('Cart is closed')
    const token = createQrId()
    const ticket: LocalTicket = {
      id: createQrId(),
      token,
      slug: input.slug,
      place_name: place.name,
      pay_code: generatePayCode(unpaidCodes()),
      payment_method: input.payment_method,
      payment_status: 'unpaid',
      order_number: null,
      fulfillment: input.fulfillment,
      items: input.items,
      total_amount: input.total_amount,
      status: 'pending'
    }
    tickets.set(token, ticket)
    persist()
    return ticket
  },

  getTicket(token: string): CustomerTicket {
    hydrate()
    const ticket = tickets.get(token)
    if (!ticket) throw new Error('Ticket not found')
    return ticket
  },

  withdraw(token: string) {
    hydrate()
    const ticket = tickets.get(token)
    if (!ticket) return
    if (ticket.payment_status === 'paid') throw new Error('Ticket is no longer unpaid')
    ticket.status = 'cancelled'
    ticket.pay_code = null
    persist()
  },

  submitGcashProof(token: string, fileName: string): CustomerTicket {
    hydrate()
    const ticket = tickets.get(token)
    if (!ticket) throw new Error('Ticket not found')
    if (ticket.status === 'cancelled' || ticket.payment_status === 'paid') throw new Error('Ticket is no longer unpaid')
    if (ticket.proof_name) throw new Error('Screenshot already submitted')
    ticket.proof_name = fileName
    ticket.payment_status = 'pending_review'
    ticket.payment_method = 'gcash'
    persist()
    return ticket
  },

  toStaffOrder(ticket: LocalTicket): Order {
    return {
      id: ticket.id,
      total_amount: ticket.total_amount,
      payment_method: ticket.payment_method,
      status: ticket.status === 'cancelled' ? 'cancelled' : 'pending',
      order_fulfillment: ticket.fulfillment,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      created_by: null,
      updated_by: null,
      source: 'qr',
      qr_place_name: ticket.place_name,
      pay_code: ticket.pay_code,
      payment_status: ticket.payment_status,
      payment_proof_path: ticket.proof_name ?? null,
      order_number: ticket.order_number,
      customer_token: ticket.token
    }
  },

  listAwaiting(): Order[] {
    hydrate()
    return [...tickets.values()]
      .filter((ticket) => {
        if (ticket.status === 'cancelled' || ticket.payment_status === 'paid') return false
        if (ticket.payment_method === 'gcash' && ticket.payment_status === 'unpaid') return false
        return true
      })
      .map((ticket) => this.toStaffOrder(ticket))
  },

  listKitchen(): Order[] {
    hydrate()
    return [...tickets.values()]
      .filter((ticket) => ticket.status !== 'cancelled' && ticket.payment_status === 'paid')
      .map((ticket) => this.toStaffOrder(ticket))
  },

  markPaid(id: string, method: 'cash' | 'gcash'): Order {
    hydrate()
    if (!storeOpen) throw new Error('Cart is closed')
    const ticket = [...tickets.values()].find((row) => row.id === id)
    if (!ticket || ticket.payment_status === 'paid' || ticket.status === 'cancelled') throw new Error('Ticket is no longer unpaid')
    ticket.payment_status = 'paid'
    ticket.payment_method = method
    ticket.order_number = nextNumber
    nextNumber += 1
    persist()
    return {
      id: ticket.id,
      total_amount: ticket.total_amount,
      payment_method: method,
      status: 'pending',
      order_fulfillment: ticket.fulfillment,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      created_by: null,
      updated_by: null,
      source: 'qr',
      qr_place_name: ticket.place_name,
      pay_code: ticket.pay_code,
      payment_status: 'paid',
      order_number: ticket.order_number,
      customer_token: ticket.token
    }
  },

  cancelUnpaid(id: string) {
    hydrate()
    const ticket = [...tickets.values()].find((row) => row.id === id)
    if (!ticket) return
    ticket.status = 'cancelled'
    ticket.pay_code = null
    persist()
  },

  cancelLeftoverUnpaid() {
    hydrate()
    for (const ticket of tickets.values()) {
      if (ticket.payment_status !== 'paid' && ticket.status !== 'cancelled') {
        ticket.status = 'cancelled'
        ticket.pay_code = null
      }
    }
    persist()
  }
}
