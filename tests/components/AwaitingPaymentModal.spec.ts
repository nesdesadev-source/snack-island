/** @vitest-environment happy-dom */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import AwaitingPaymentModal from '../../src/components/AwaitingPaymentModal.vue'
import type { Order } from '../../src/models'

const markPaid = vi.fn(async () => ({ id: '1', payment_status: 'paid', order_number: 12847 }))

const getOrderItems = vi.fn(async () => [
  { id: 'i1', order_id: 'cash-1', quantity: 1, subtotal: 150, created_at: null, created_by: null, menu_id: 'ib' }
])
const deductInventoryForOrder = vi.fn(async () => undefined)
const redeemVouchers = vi.fn(async () => [])
const releaseVouchersForOrder = vi.fn(async () => [])
const cancelUnpaid = vi.fn(async () => undefined)
const resolveQrProofUrl = vi.fn(async (path: string) => `https://cdn.example/${path}`)

vi.mock('../../src/services/qrStaffService', () => ({
  qrStaffService: {
    markPaid: (...args: unknown[]) => markPaid(...args),
    cancelUnpaid: (...args: unknown[]) => cancelUnpaid(...args),
    applyUnpaidAdjustments: vi.fn()
  }
}))

vi.mock('../../src/services/orderService', () => ({
  OrderService: {
    getOrderItems: (...args: unknown[]) => getOrderItems(...args),
    getOrderItemsBulk: async (ids: string[]) => getOrderItems(ids[0]),
    checkInventoryForOrderItems: vi.fn(async () => ({ isAvailable: true, insufficientItems: [] }))
  }
}))

vi.mock('../../src/modules/orders/inventoryDeduction', () => ({
  deductInventoryForOrder: (...args: unknown[]) => deductInventoryForOrder(...args)
}))

vi.mock('../../src/modules/qr/qrProofUrl', () => ({
  resolveQrProofUrl: (...args: unknown[]) => resolveQrProofUrl(...(args as [string]))
}))

vi.mock('../../src/services/voucherService', () => ({
  voucherService: {
    lookupForRedemption: vi.fn(async () => ({ id: 'v1', code: 'ISB-231' })),
    redeemVouchers: (...args: unknown[]) => redeemVouchers(...args),
    releaseVouchersForOrder: (...args: unknown[]) => releaseVouchersForOrder(...args)
  }
}))

function cashOrder(): Order {
  return {
    id: 'cash-1',
    total_amount: 843,
    payment_method: 'cash',
    status: 'pending',
    order_fulfillment: 'dine_in',
    created_at: null,
    updated_at: null,
    created_by: null,
    updated_by: null,
    source: 'qr',
    qr_place_name: 'N&F Guesthouse',
    pay_code: '4821',
    payment_status: 'unpaid'
  }
}

function gcashOrder(): Order {
  return {
    ...cashOrder(),
    id: 'gcash-1',
    payment_method: 'gcash',
    pay_code: '5930',
    payment_status: 'pending_review',
    payment_proof_path: 'proof.png',
    total_amount: 150
  }
}

async function mountModal(order: Order) {
  const el = document.createElement('div')
  const app = createApp(AwaitingPaymentModal, { order })
  app.mount(el)
  await nextTick()
  return { el, app }
}

async function flushPaid() {
  for (let i = 0; i < 8; i += 1) {
    await Promise.resolve()
    await nextTick()
  }
}

describe('AwaitingPaymentModal', () => {
  it('highlights Cash and hides the screenshot on a cash ticket', async () => {
    const { el } = await mountModal(cashOrder())
    const cash = [...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Cash')
    expect(cash?.className).toContain('on')
    expect(el.textContent).not.toContain('Show screenshot')
    expect(el.textContent).toContain('Pay code 4821')
    expect([...el.querySelectorAll('button')].map((btn) => btn.textContent)).toEqual(
      expect.arrayContaining(['Cash', 'GCash', 'Cancel', 'Paid'])
    )
    expect(el.textContent).not.toContain('Maya')
  })

  it('highlights GCash and shows a Show screenshot button on a GCash ticket', async () => {
    const { el } = await mountModal(gcashOrder())
    const gcash = [...el.querySelectorAll('button')].find((btn) => btn.textContent === 'GCash')
    expect(gcash?.className).toContain('on')
    expect(el.textContent).toContain('Pay code 5930')
    expect(el.textContent).not.toContain('no pay code')
    expect([...el.querySelectorAll('button')].some((btn) => btn.textContent === 'Show screenshot')).toBe(true)
    expect(el.querySelector('img[alt="GCash screenshot"]')).toBeNull()
  })

  it('opens a screenshot modal with the GCash image', async () => {
    const { el } = await mountModal(gcashOrder())
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Show screenshot')?.click()
    await Promise.resolve()
    await nextTick()
    await Promise.resolve()
    await nextTick()
    expect(resolveQrProofUrl).toHaveBeenCalledWith('proof.png')
    const image = el.querySelector('img[alt="GCash screenshot"]') as HTMLImageElement
    expect(image?.getAttribute('src')).toBe('https://cdn.example/proof.png')
  })

  it('keeps the screenshot Close button readable on the white modal', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/AwaitingPaymentModal.vue'), 'utf8')
    expect(source).toMatch(/\.shot-modal\s*\{[^}]*color:\s*#1d1d1f/)
    expect(source).toMatch(/\.shot-modal button\s*\{[^}]*color:\s*#1d1d1f/)
  })

  it('shows a burger note on the unpaid ticket', async () => {
    getOrderItems.mockResolvedValueOnce([
      { id: 'i1', order_id: 'cash-1', quantity: 1, subtotal: 150, created_at: null, created_by: null, menu_id: 'ib', note: 'No ketchup' }
    ])
    const { el } = await mountModal(cashOrder())
    for (let i = 0; i < 8; i += 1) {
      await Promise.resolve()
      await nextTick()
    }
    expect(el.textContent).toContain('No ketchup')
  })

  it('marks the ticket paid', async () => {
    const { el } = await mountModal(cashOrder())
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Paid')?.click()
    await flushPaid()
    expect(markPaid).toHaveBeenCalledWith('cash-1', 'cash')
  })

  it('shows the mark-paid error on the ticket instead of leaving Paid silent', async () => {
    markPaid.mockRejectedValueOnce({ message: 'Not authenticated' })
    const { el } = await mountModal(cashOrder())
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Paid')?.click()
    await flushPaid()
    expect(el.textContent).toContain('Not authenticated')
    expect([...el.querySelectorAll('button')].some((btn) => btn.textContent === 'Paid')).toBe(true)
  })

  it('loads ticket items and deducts inventory when the modal opened without items', async () => {
    const { el } = await mountModal(cashOrder())
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Paid')?.click()
    await flushPaid()
    expect(getOrderItems).toHaveBeenCalledWith('cash-1')
    expect(deductInventoryForOrder).toHaveBeenCalled()
  })

  it('redeems a voucher on Paid and releases it on Cancel', async () => {
    vi.stubGlobal('confirm', vi.fn(() => true))
    const { el } = await mountModal(cashOrder())
    const input = el.querySelector('input[placeholder="ISB-231"]') as HTMLInputElement
    input.value = 'ISB-231'
    input.dispatchEvent(new Event('input'))
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Add')?.click()
    await nextTick()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Paid')?.click()
    await flushPaid()
    expect(redeemVouchers).toHaveBeenCalledWith(['ISB-231'], 'cash-1')

    const cancelled = await mountModal(cashOrder())
    const cancelInput = cancelled.el.querySelector('input[placeholder="ISB-231"]') as HTMLInputElement
    cancelInput.value = 'ISB-231'
    cancelInput.dispatchEvent(new Event('input'))
    ;[...cancelled.el.querySelectorAll('button')].find((btn) => btn.textContent === 'Add')?.click()
    await nextTick()
    await nextTick()
    ;[...cancelled.el.querySelectorAll('button')].find((btn) => btn.textContent === 'Cancel')?.click()
    await Promise.resolve()
    await nextTick()
    expect(releaseVouchersForOrder).toHaveBeenCalledWith('cash-1')
  })
})
