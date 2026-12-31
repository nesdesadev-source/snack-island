/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it } from 'vitest'
import { qrLocalBackend } from '../../src/modules/qr/qrLocalBackend'

describe('qrLocalBackend persistence', () => {
  beforeEach(() => {
    const store = new Map<string, string>()
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => { store.set(key, value) },
        removeItem: (key: string) => { store.delete(key) }
      }
    })
    qrLocalBackend.setStoreOpen(true)
  })

  it('keeps an unpaid cash ticket after the in-memory page reloads', () => {
    const ticket = qrLocalBackend.createOrder({
      slug: 'cart',
      fulfillment: 'dine_in',
      payment_method: 'cash',
      items: [],
      total_amount: 150
    })
    qrLocalBackend.reloadFromStorage()
    const awaiting = qrLocalBackend.listAwaiting()
    expect(awaiting.some((order) => order.pay_code === ticket.pay_code)).toBe(true)
  })

  it('keeps an unpaid GCash ticket off Awaiting payment until a screenshot is submitted', () => {
    const ticket = qrLocalBackend.createOrder({
      slug: 'cart',
      fulfillment: 'dine_in',
      payment_method: 'gcash',
      items: [],
      total_amount: 45
    })
    expect(qrLocalBackend.listAwaiting().some((order) => order.customer_token === ticket.token)).toBe(false)
    qrLocalBackend.submitGcashProof(ticket.token, 'proof.png')
    expect(qrLocalBackend.listAwaiting().some((order) => order.customer_token === ticket.token)).toBe(true)
  })

  it('gives a GCash ticket a 4-digit pay code', () => {
    const ticket = qrLocalBackend.createOrder({
      slug: 'cart',
      fulfillment: 'dine_in',
      payment_method: 'gcash',
      items: [],
      total_amount: 45
    })
    expect(ticket.pay_code).toMatch(/^\d{4}$/)
  })

  it('creates a cash ticket when crypto.randomUUID is missing', () => {
    const original = crypto.randomUUID
    Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: undefined })
    try {
      const ticket = qrLocalBackend.createOrder({
        slug: 'cart',
        fulfillment: 'dine_in',
        payment_method: 'cash',
        items: [{ menu_id: 'it', name: 'Iced Tea', quantity: 1, price: 45 }],
        total_amount: 45
      })
      expect(ticket.pay_code).toMatch(/^\d{4}$/)
      expect(ticket.token).toMatch(/^[0-9a-f-]{36}$/)
    } finally {
      Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: original })
    }
  })

  it('keeps a burger note on the staff ticket items', () => {
    const ticket = qrLocalBackend.createOrder({
      slug: 'cart',
      fulfillment: 'dine_in',
      payment_method: 'cash',
      items: [{ menu_id: 'ib', name: 'Island Burger', quantity: 1, price: 150, is_spicy: false, note: 'No ketchup' }],
      total_amount: 150
    })
    const order = qrLocalBackend.listAwaiting().find((row) => row.pay_code === ticket.pay_code)
    expect(qrLocalBackend.listTicketItems(order!.id)[0]).toEqual(expect.objectContaining({ note: 'No ketchup' }))
  })

  it('refuses a GCash screenshot on a withdrawn ticket', () => {
    const ticket = qrLocalBackend.createOrder({
      slug: 'cart',
      fulfillment: 'dine_in',
      payment_method: 'gcash',
      items: [],
      total_amount: 45
    })
    qrLocalBackend.withdraw(ticket.token)
    expect(() => qrLocalBackend.submitGcashProof(ticket.token, 'proof.png')).toThrow(/cancelled|withdrawn|no longer/i)
  })
})
