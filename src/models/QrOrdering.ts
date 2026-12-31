export type OrderSource = 'pos' | 'qr'
export type QrPaymentStatus = 'unpaid' | 'pending_review' | 'paid'
export type QrPayMethod = 'cash' | 'gcash'
export type CustomerMenuTab = 'burgers' | 'meals' | 'drinks'

export interface QrPlace {
  id: string
  name: string
  slug: string
  is_active: boolean
}

export interface CustomerTicketItem {
  menu_id?: string
  name: string
  quantity: number
  price: number
  subtotal?: number
  is_spicy?: boolean
  needs_box?: boolean
  note?: string
}

export interface CustomerTicket {
  token: string
  slug: string
  place_name: string
  pay_code: string | null
  payment_method: QrPayMethod
  payment_status: QrPaymentStatus
  order_number: number | null
  fulfillment: 'dine_in' | 'take_out'
  items: CustomerTicketItem[]
  total_amount: number
  status: 'pending' | 'cancelled' | 'ready' | 'completed'
}

export interface CreateQrOrderInput {
  slug: string
  fulfillment: 'dine_in' | 'take_out'
  items: CustomerTicketItem[]
  total_amount: number
  payment_method: QrPayMethod
}
