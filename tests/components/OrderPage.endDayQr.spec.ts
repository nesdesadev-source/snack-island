/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import OrderPage from '../../src/components/OrderPage.vue'
import { qrLocalBackend } from '../../src/modules/qr/qrLocalBackend'

const closeSession = vi.fn(async () => ({ id: 's1' }))
const getActiveSession = vi.fn(async () => ({
  id: 's1',
  opened_at: '2026-12-31T00:00:00.000Z',
  closed_at: null
}))
const listAwaiting = vi.fn(async () => [
  {
    id: 'qr-1',
    total_amount: 150,
    payment_method: 'cash',
    status: 'pending',
    source: 'qr',
    payment_status: 'unpaid',
    pay_code: '4821'
  }
])
const cancelLeftoverUnpaid = vi.fn(async () => undefined)
const markPaid = vi.fn()

vi.mock('../../src/services/storeSessionService', () => ({
  StoreSessionService: {
    getActiveSession: (...args: unknown[]) => getActiveSession(...args),
    closeSession: (...args: unknown[]) => closeSession(...args),
    getSessionRange: () => ({
      start: new Date('2026-12-31T00:00:00.000Z'),
      end: new Date('2026-12-31T23:59:59.000Z')
    })
  }
}))

vi.mock('../../src/services/orderService', () => ({
  OrderService: {
    getOrders: vi.fn(async () => []),
    getOrderItemsBulk: vi.fn(async () => [])
  }
}))

vi.mock('../../src/services/expenseService', () => ({
  expenseService: { getAll: vi.fn(async () => []) }
}))

vi.mock('../../src/services/qrStaffService', () => ({
  qrStaffService: {
    listAwaiting: (...args: unknown[]) => listAwaiting(...args),
    cancelLeftoverUnpaid: (...args: unknown[]) => cancelLeftoverUnpaid(...args),
    markPaid: (...args: unknown[]) => markPaid(...args),
    cancelUnpaid: vi.fn()
  }
}))

vi.mock('../../src/services/menuItemService', () => ({
  menuItemService: { getMenuItems: vi.fn(async () => []) }
}))

vi.mock('../../src/components/OrderForm.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../../src/components/VoucherOrderForm.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../../src/components/OrderTypeSelectorModal.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../../src/components/ProfitProgressCircle.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../../src/components/OrderQueue.vue', () => ({ default: { template: '<div />', methods: { refreshAll: vi.fn() } } }))

describe('OrderPage End Day QR tickets', () => {
  beforeEach(() => {
    closeSession.mockClear()
    cancelLeftoverUnpaid.mockClear()
    getActiveSession.mockReset()
    getActiveSession.mockResolvedValue({
      id: 's1',
      opened_at: '2026-12-31T00:00:00.000Z',
      closed_at: null
    })
    vi.stubGlobal('confirm', vi.fn(() => true))
    qrLocalBackend.setStoreOpen(true)
  })

  it('warns about unpaid QR tickets and cancels leftovers after close', async () => {
    const el = document.createElement('div')
    const app = createApp(OrderPage)
    app.mount(el)
    for (let i = 0; i < 8; i += 1) {
      await Promise.resolve()
      await nextTick()
    }

    const endDay = [...el.querySelectorAll('button')].find((btn) => btn.textContent?.includes('End Day'))
    expect(endDay).toBeTruthy()
    endDay?.click()
    await Promise.resolve()
    await nextTick()

    expect(confirm).toHaveBeenCalled()
    expect(String(vi.mocked(confirm).mock.calls[0]?.[0])).toMatch(/unpaid QR/i)
    expect(closeSession).toHaveBeenCalled()
    expect(cancelLeftoverUnpaid).toHaveBeenCalled()
    app.unmount()
  })

  it('does not mark unpaid tickets paid after the day is closed', () => {
    const ticket = qrLocalBackend.createOrder({
      slug: 'cart',
      fulfillment: 'dine_in',
      payment_method: 'cash',
      items: [],
      total_amount: 150
    })
    qrLocalBackend.setStoreOpen(false)
    expect(() => qrLocalBackend.createOrder({
      slug: 'cart',
      fulfillment: 'dine_in',
      payment_method: 'cash',
      items: [],
      total_amount: 150
    })).toThrow(/closed/i)
    const unpaid = qrLocalBackend.listAwaiting().find((order) => order.customer_token === ticket.token)
    expect(unpaid).toBeTruthy()
    expect(() => qrLocalBackend.markPaid(unpaid!.id, 'cash')).toThrow(/closed/i)
  })

  it('keeps the POS closed when there is no live store session', async () => {
    getActiveSession.mockResolvedValue(null)
    qrLocalBackend.setStoreOpen(true)
    const el = document.createElement('div')
    const app = createApp(OrderPage)
    app.mount(el)
    for (let i = 0; i < 8; i += 1) {
      await Promise.resolve()
      await nextTick()
    }
    expect(el.textContent).toMatch(/Start Day|No active session/i)
    expect(() => qrLocalBackend.createOrder({
      slug: 'cart',
      fulfillment: 'dine_in',
      payment_method: 'cash',
      items: [],
      total_amount: 150
    })).toThrow(/closed/i)
    app.unmount()
  })
})
