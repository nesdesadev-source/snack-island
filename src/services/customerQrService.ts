import { supabase } from '../supabase'
import type { MenuItem } from '../models/MenuItem'
import type { CreateQrOrderInput, CustomerTicket, QrPlace } from '../models/QrOrdering'
import { qrLocalBackend } from '../modules/qr/qrLocalBackend'
import { withLocalFallback } from '../modules/qr/qrFallback'
import { resolveShopGcashQrUrl } from '../modules/qr/qrGcashUrl'
import { StoreSessionService } from './storeSessionService'

async function syncMockStoreOpen() {
  try {
    qrLocalBackend.setStoreOpen(Boolean(await StoreSessionService.getActiveSession()))
  } catch {
    // Keep the last known mock day if the live session cannot be read.
  }
}

function firstRow<T>(data: T | T[] | null): T | null {
  if (!data) return null
  return Array.isArray(data) ? data[0] ?? null : data
}

async function createOrder(input: CreateQrOrderInput): Promise<CustomerTicket> {
  return withLocalFallback(async () => {
    const { data, error } = await supabase.rpc('create_qr_order', {
      p_slug: input.slug,
      p_payment_method: input.payment_method,
      p_fulfillment: input.fulfillment,
      p_total_amount: input.total_amount,
      p_items: input.items
    })
    if (error) throw error
    const row = firstRow(data as Array<{ token: string; pay_code: string | null; payment_status: CustomerTicket['payment_status']; place_name: string }>)
    if (!row) throw new Error('Failed to create QR order')
    return {
      token: row.token,
      slug: input.slug,
      place_name: row.place_name,
      pay_code: row.pay_code,
      payment_method: input.payment_method,
      payment_status: row.payment_status,
      order_number: null,
      fulfillment: input.fulfillment,
      items: input.items,
      total_amount: input.total_amount,
      status: 'pending' as const
    }
  }, async () => {
    await syncMockStoreOpen()
    return qrLocalBackend.createOrder(input)
  })
}

export const customerQrService = {
  async getPlace(slug: string): Promise<(QrPlace & { store_open?: boolean }) | null> {
    return withLocalFallback(async () => {
      const { data, error } = await supabase.rpc('get_qr_place', { p_slug: slug })
      if (error) throw error
      return firstRow(data as Array<QrPlace & { store_open?: boolean }>)
    }, async () => {
      await syncMockStoreOpen()
      return qrLocalBackend.getPlace(slug)
    })
  },

  async getMenu(): Promise<MenuItem[]> {
    return withLocalFallback(async () => {
      const { data, error } = await supabase.rpc('get_qr_menu')
      if (error) throw error
      return (data || []) as MenuItem[]
    }, async () => {
      const { data, error } = await supabase.rpc('get_menu_items')
      if (error) throw error
      return (data || []) as MenuItem[]
    })
  },

  async getGcashQrUrl(): Promise<string | null> {
    return withLocalFallback(async () => {
      const { data, error } = await supabase.rpc('get_shop_gcash_qr')
      if (error) throw error
      return resolveShopGcashQrUrl((data as string | null) ?? null)
    }, () => qrLocalBackend.getGcashQrUrl())
  },

  createCashOrder(input: CreateQrOrderInput): Promise<CustomerTicket> {
    return createOrder({ ...input, payment_method: 'cash' })
  },

  createGcashOrder(input: CreateQrOrderInput): Promise<CustomerTicket> {
    return createOrder({ ...input, payment_method: 'gcash' })
  },

  async getTicket(token: string): Promise<CustomerTicket> {
    return withLocalFallback(async () => {
      const { data, error } = await supabase.rpc('get_qr_ticket', { p_token: token })
      if (error) throw error
      return data as CustomerTicket
    }, () => qrLocalBackend.getTicket(token))
  },

  async withdraw(token: string): Promise<void> {
    return withLocalFallback(async () => {
      const { error } = await supabase.rpc('withdraw_qr_order', { p_token: token })
      if (error) throw error
    }, () => qrLocalBackend.withdraw(token))
  },

  async submitGcashProof(token: string, file: File): Promise<CustomerTicket> {
    return withLocalFallback(async () => {
      const safeName = file.name.replace(/[^\w.\-]+/g, '_')
      const path = `${token}-${Date.now()}-${safeName}`
      const upload = await supabase.storage.from('qr-payment-proofs').upload(path, file, { upsert: false })
      if (upload.error) throw upload.error
      const { error } = await supabase.rpc('submit_qr_gcash', { p_token: token, p_proof_path: path })
      if (error) throw error
      return this.getTicket(token)
    }, () => qrLocalBackend.submitGcashProof(token, file.name))
  }
}
