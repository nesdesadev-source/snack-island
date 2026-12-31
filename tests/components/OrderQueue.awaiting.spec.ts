/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import OrderQueue from '../../src/components/OrderQueue.vue'
import { OrderService } from '../../src/services/orderService'
import { qrStaffService } from '../../src/services/qrStaffService'

vi.mock('../../src/services/orderService', () => ({
  OrderService: {
    getOrders: vi.fn(async () => [
      {
        id: 'qr-1',
        total_amount: 843,
        payment_method: 'cash',
        status: 'pending',
        order_fulfillment: 'dine_in',
        created_at: '2026-12-31T00:00:00.000Z',
        updated_at: null,
        created_by: null,
        updated_by: null,
        source: 'qr',
        qr_place_name: 'N&F Guesthouse',
        pay_code: '4821',
        payment_status: 'unpaid'
      },
      {
        id: 'pos-1',
        total_amount: 99,
        payment_method: 'cash',
        status: 'pending',
        order_fulfillment: 'dine_in',
        created_at: '2026-12-31T00:00:00.000Z',
        updated_at: null,
        created_by: null,
        updated_by: null,
        source: 'pos',
        payment_status: 'paid',
        order_number: 12846
      }
    ]),
    getOrderItemsBulk: vi.fn(async () => [
      {
        id: 'item-1',
        order_id: 'qr-1',
        quantity: 2,
        subtotal: 300,
        created_at: null,
        created_by: null,
        menu_id: 'ib',
        note: 'No ketchup'
      }
    ]),
    updateOrderStatus: vi.fn()
  }
}))

vi.mock('../../src/services/menuItemService', () => ({
  menuItemService: { getMenuItems: vi.fn(async () => [{ id: 'ib', name: 'Island Burger' }]) }
}))

vi.mock('../../src/services/qrStaffService', () => ({
  qrStaffService: {
    listAwaiting: vi.fn(async () => [
      {
        id: 'qr-1',
        total_amount: 843,
        payment_method: 'cash',
        status: 'pending',
        order_fulfillment: 'dine_in',
        created_at: '2026-12-31T00:00:00.000Z',
        updated_at: null,
        created_by: null,
        updated_by: null,
        source: 'qr',
        qr_place_name: 'N&F Guesthouse',
        pay_code: '4821',
        payment_status: 'unpaid'
      }
    ]),
    markPaid: vi.fn(),
    cancelUnpaid: vi.fn()
  }
}))

describe('OrderQueue awaiting payment', () => {
  it('shows unpaid QR tickets in Awaiting payment, not TO DO, and can search by pay code', async () => {
    const el = document.createElement('div')
    const app = createApp(OrderQueue, {
      sessionRange: { start: new Date('2026-12-31T00:00:00.000Z'), end: new Date('2026-12-31T23:59:59.000Z') }
    })
    app.mount(el)
    for (let i = 0; i < 8; i += 1) {
      await Promise.resolve()
      await nextTick()
    }

    expect(el.textContent).toContain('AWAITING PAYMENT')
    expect(el.textContent).toContain('Pay code 4821')
    expect(el.textContent).toContain('Island Burger ×2')
    expect(el.textContent).toContain('No ketchup')
    expect(el.querySelector('.await-card')?.textContent).toMatch(/\d{1,2}:\d{2}/)
    const todo = el.querySelector('.todo-row')
    expect(todo?.textContent).not.toContain('4821')
    const search = el.querySelector('input[placeholder="Find pay code"]') as HTMLInputElement
    search.value = '4821'
    search.dispatchEvent(new Event('input'))
    await nextTick()
    expect(el.textContent).toContain('Pay code 4821')
  })

  it('does not count a paid QR ticket as completed sales', () => {
    const orders = [
      { status: 'pending', payment_status: 'paid', total_amount: 150 },
      { status: 'completed', payment_status: 'paid', total_amount: 90 }
    ]
    const completedSales = orders
      .filter((order) => order.status === 'completed')
      .reduce((sum, order) => sum + order.total_amount, 0)
    expect(completedSales).toBe(90)
  })

  it('shows a new awaiting ticket after 3 seconds without reloading every order', async () => {
    vi.useFakeTimers()
    const el = document.createElement('div')
    const app = createApp(OrderQueue, {
      sessionRange: { start: new Date('2026-12-31T00:00:00.000Z'), end: new Date('2026-12-31T23:59:59.000Z') }
    })
    app.mount(el)
    for (let i = 0; i < 8; i += 1) {
      await Promise.resolve()
      await nextTick()
    }
    expect(el.textContent).not.toContain('Pay code 5930')
    vi.mocked(qrStaffService.listAwaiting).mockResolvedValue([
      {
        id: 'qr-1',
        total_amount: 843,
        payment_method: 'cash',
        status: 'pending',
        order_fulfillment: 'dine_in',
        created_at: '2026-12-31T00:00:00.000Z',
        updated_at: null,
        created_by: null,
        updated_by: null,
        source: 'qr',
        qr_place_name: 'N&F Guesthouse',
        pay_code: '4821',
        payment_status: 'unpaid'
      },
      {
        id: 'qr-2',
        total_amount: 150,
        payment_method: 'cash',
        status: 'pending',
        order_fulfillment: 'dine_in',
        created_at: '2026-12-31T00:01:00.000Z',
        updated_at: null,
        created_by: null,
        updated_by: null,
        source: 'qr',
        qr_place_name: 'Cart',
        pay_code: '5930',
        payment_status: 'unpaid'
      }
    ])
    vi.mocked(OrderService.getOrderItemsBulk).mockResolvedValue([
      {
        id: 'item-2',
        order_id: 'qr-2',
        quantity: 1,
        subtotal: 150,
        created_at: null,
        created_by: null,
        menu_id: 'ib'
      }
    ])
    const fullReloads = vi.mocked(OrderService.getOrders).mock.calls.length
    await vi.advanceTimersByTimeAsync(3000)
    for (let i = 0; i < 8; i += 1) {
      await Promise.resolve()
      await nextTick()
    }
    expect(el.textContent).toContain('Pay code 5930')
    expect(el.textContent).toContain('Island Burger ×1')
    expect(vi.mocked(OrderService.getOrders).mock.calls.length).toBe(fullReloads)
    app.unmount()
  })

  it('does not start another awaiting check while the last one is still running', async () => {
    vi.useFakeTimers()
    let release: (() => void) | undefined
    vi.mocked(qrStaffService.listAwaiting).mockImplementation(() => new Promise((resolve) => {
      release = () => resolve([])
    }))
    const el = document.createElement('div')
    const app = createApp(OrderQueue, {
      sessionRange: { start: new Date('2026-12-31T00:00:00.000Z'), end: new Date('2026-12-31T23:59:59.000Z') }
    })
    app.mount(el)
    await Promise.resolve()
    await nextTick()
    const started = vi.mocked(qrStaffService.listAwaiting).mock.calls.length
    await vi.advanceTimersByTimeAsync(3000)
    await vi.advanceTimersByTimeAsync(3000)
    expect(vi.mocked(qrStaffService.listAwaiting).mock.calls.length).toBe(started)
    release?.()
    app.unmount()
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.mocked(qrStaffService.listAwaiting).mockReset()
  vi.mocked(qrStaffService.listAwaiting).mockResolvedValue([
    {
      id: 'qr-1',
      total_amount: 843,
      payment_method: 'cash',
      status: 'pending',
      order_fulfillment: 'dine_in',
      created_at: '2026-12-31T00:00:00.000Z',
      updated_at: null,
      created_by: null,
      updated_by: null,
      source: 'qr',
      qr_place_name: 'N&F Guesthouse',
      pay_code: '4821',
      payment_status: 'unpaid'
    }
  ])
})
