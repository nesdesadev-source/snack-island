import { beforeEach, describe, expect, it, vi } from 'vitest'

const from = vi.fn()
const rpc = vi.fn()

vi.mock('../../src/supabase', () => ({
  supabase: {
    from: (...args: unknown[]) => from(...args),
    rpc: (...args: unknown[]) => rpc(...args)
  }
}))

vi.mock('../../src/modules/orders/inventoryDeduction', () => ({
  deductInventoryForOrder: vi.fn(),
  restoreInventoryForOrder: vi.fn(),
  checkInventoryAvailability: vi.fn(),
  getInventoryImpactSummary: vi.fn()
}))

import { OrderService } from '../../src/services/orderService'

describe('OrderService.getOrderItems', () => {
  beforeEach(() => {
    from.mockReset()
    rpc.mockReset()
  })

  it('loads one ticket from order_items so the live get_order_items overload cannot block Paid', async () => {
    const select = vi.fn().mockReturnValue({
      in: vi.fn().mockResolvedValue({
        data: [{
          id: 'i1',
          order_id: 'ord-1',
          menu_id: 'iced-tea',
          quantity: 1,
          subtotal: 30,
          created_at: null,
          created_by: null,
          fries_option: 'plain',
          is_spicy: false,
          drink_option: 'iced_tea',
          note: null
        }],
        error: null
      })
    })
    from.mockReturnValue({ select })

    const items = await OrderService.getOrderItems('ord-1')

    expect(from).toHaveBeenCalledWith('order_items')
    expect(rpc).not.toHaveBeenCalledWith('get_order_items', expect.anything())
    expect(items).toEqual([
      expect.objectContaining({ id: 'i1', order_id: 'ord-1', menu_id: 'iced-tea', quantity: 1 })
    ])
  })
})
