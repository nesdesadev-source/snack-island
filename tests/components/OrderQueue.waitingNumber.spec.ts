/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import OrderQueue from '../../src/components/OrderQueue.vue'

vi.mock('../../src/services/orderService', () => ({
  OrderService: {
    getOrders: vi.fn(async () => [
      {
        id: 'qr-paid-1',
        total_amount: 150,
        payment_method: 'cash',
        status: 'pending',
        order_fulfillment: 'dine_in',
        created_at: '2026-12-31T00:00:00.000Z',
        updated_at: null,
        created_by: null,
        updated_by: null,
        source: 'qr',
        qr_place_name: 'N&F Guesthouse',
        pay_code: '7712',
        payment_status: 'paid',
        order_number: 12847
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
        id: 'local-item',
        order_id: 'qr-paid-1',
        quantity: 1,
        subtotal: 150,
        created_at: null,
        created_by: null,
        menu_id: 'ib',
        name: 'Island Burger'
      }
    ]),
    updateOrderStatus: vi.fn()
  }
}))

vi.mock('../../src/services/menuItemService', () => ({
  menuItemService: { getMenuItems: vi.fn(async () => []) }
}))

vi.mock('../../src/services/qrStaffService', () => ({
  qrStaffService: {
    listAwaiting: vi.fn(async () => []),
    markPaid: vi.fn(),
    cancelUnpaid: vi.fn()
  }
}))

describe('OrderQueue waiting numbers', () => {
  it('shows waiting numbers on kitchen tickets and pay code only for QR cash', async () => {
    const el = document.createElement('div')
    const app = createApp(OrderQueue, {
      sessionRange: { start: new Date('2026-12-31T00:00:00.000Z'), end: new Date('2026-12-31T23:59:59.000Z') }
    })
    app.mount(el)
    for (let i = 0; i < 8; i += 1) {
      await Promise.resolve()
      await nextTick()
    }

    const todo = el.querySelector('.todo-row')
    expect(todo?.textContent).toContain('Waiting #')
    expect(todo?.textContent).toContain('12847')
    expect(todo?.textContent).toContain('Pay code 7712')
    expect(todo?.textContent).toContain('12846')
    const walkUpCard = [...(todo?.querySelectorAll('.order-card') || [])].find((card) => card.textContent?.includes('12846'))
    expect(walkUpCard?.textContent).not.toContain('Pay code')
    expect(todo?.textContent).not.toContain('#qr-pai')
    expect(todo?.textContent).toContain('Island Burger ×1')
  })
})
