import { supabase } from '../supabase'
import type { Order } from '../models/Order'
import { qrLocalBackend } from '../modules/qr/qrLocalBackend'
import { withLocalFallback } from '../modules/qr/qrFallback'

export const qrStaffService = {
  async listAwaiting(): Promise<Order[]> {
    return withLocalFallback(async () => {
      const { data, error } = await supabase.rpc('list_awaiting_payment_orders')
      if (error) throw error
      return (data || []) as Order[]
    }, () => qrLocalBackend.listAwaiting())
  },

  async markPaid(id: string, method: 'cash' | 'gcash'): Promise<Order> {
    return withLocalFallback(async () => {
      const { data, error } = await supabase.rpc('mark_qr_order_paid', {
        p_id: id,
        p_payment_method: method
      })
      if (error) throw error
      return (Array.isArray(data) ? data[0] : data) as Order
    }, () => qrLocalBackend.markPaid(id, method))
  },

  async applyUnpaidAdjustments(id: string, totalAmount: number, discountId: string | null): Promise<void> {
    return withLocalFallback(async () => {
      const { error } = await supabase.rpc('apply_unpaid_qr_adjustments', {
        p_id: id,
        p_total_amount: totalAmount,
        p_discount_id: discountId
      })
      if (error) throw error
    }, () => qrLocalBackend.applyUnpaidAdjustments(id, totalAmount, discountId))
  },

  async cancelUnpaid(id: string): Promise<void> {
    return withLocalFallback(async () => {
      const { error } = await supabase.rpc('cancel_unpaid_qr_order', { p_id: id })
      if (error) throw error
    }, () => qrLocalBackend.cancelUnpaid(id))
  },

  async cancelLeftoverUnpaid(): Promise<void> {
    return withLocalFallback(async () => {
      const { error } = await supabase.rpc('cancel_unpaid_qr_orders_for_closed_day')
      if (error) throw error
    }, () => qrLocalBackend.cancelLeftoverUnpaid())
  }
}
