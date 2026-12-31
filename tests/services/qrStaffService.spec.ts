import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/supabase', () => ({
  supabase: {
    rpc: vi.fn()
  }
}))

import { qrStaffService } from '../../src/services/qrStaffService'
import { supabase } from '../../src/supabase'

describe('qrStaffService', () => {
  beforeEach(() => {
    vi.mocked(supabase.rpc).mockReset()
  })

  it('marks an unpaid ticket paid', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({
      data: { id: 'ord-1', payment_status: 'paid', order_number: 12847, payment_method: 'cash' },
      error: null
    } as any)

    const order = await qrStaffService.markPaid('ord-1', 'cash')

    expect(supabase.rpc).toHaveBeenCalledWith('mark_qr_order_paid', {
      p_id: 'ord-1',
      p_payment_method: 'cash'
    })
    expect(order.order_number).toBe(12847)
  })
})
