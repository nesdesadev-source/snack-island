import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/supabase', () => ({
  supabase: {
    rpc: vi.fn(),
    storage: { from: vi.fn() }
  }
}))

const getActiveSession = vi.fn()
vi.mock('../../src/services/storeSessionService', () => ({
  StoreSessionService: {
    getActiveSession: (...args: unknown[]) => getActiveSession(...args)
  }
}))

import { customerQrService } from '../../src/services/customerQrService'
import { qrLocalBackend } from '../../src/modules/qr/qrLocalBackend'
import { supabase } from '../../src/supabase'

describe('customerQrService', () => {
  beforeEach(() => {
    vi.mocked(supabase.rpc).mockReset()
    getActiveSession.mockReset()
    qrLocalBackend.setStoreOpen(false)
  })

  it('creates a cash order and returns the pay code', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({
      data: [{ token: 'tok-1', pay_code: '4821', payment_status: 'unpaid', place_name: 'Cart' }],
      error: null
    } as any)

    const ticket = await customerQrService.createCashOrder({
      slug: 'cart',
      fulfillment: 'dine_in',
      items: [{ name: 'Island Burger', quantity: 1, price: 150 }],
      total_amount: 150,
      payment_method: 'cash'
    })

    expect(supabase.rpc).toHaveBeenCalledWith('create_qr_order', expect.objectContaining({
      p_slug: 'cart',
      p_payment_method: 'cash'
    }))
    expect(ticket.pay_code).toBe('4821')
    expect(ticket.token).toBe('tok-1')
  })

  it('does not fall back to the mock when the live place says the cart is closed', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({
      data: null,
      error: { message: 'Cart is closed' }
    } as any)

    await expect(customerQrService.getPlace('cart')).rejects.toThrow(/Cart is closed/)
  })

  it('turns a stored GCash QR path into a public URL', async () => {
    const getPublicUrl = vi.fn().mockReturnValue({ data: { publicUrl: 'https://cdn.example/gcash.png' } })
    vi.mocked(supabase.storage.from).mockReturnValue({ getPublicUrl } as any)
    vi.mocked(supabase.rpc).mockResolvedValue({ data: 'gcash-qr-1.png', error: null } as any)

    const url = await customerQrService.getGcashQrUrl()

    expect(supabase.storage.from).toHaveBeenCalledWith('shop-gcash-qr')
    expect(getPublicUrl).toHaveBeenCalledWith('gcash-qr-1.png')
    expect(url).toBe('https://cdn.example/gcash.png')
  })

  it('does not fall back to the mock on a live JWT error', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({
      data: null,
      error: { message: 'JWT expired' }
    } as any)

    await expect(customerQrService.getPlace('cart')).rejects.toThrow(/JWT expired/)
  })

  it('loads the live POS menu when the QR menu RPC is missing', async () => {
    vi.mocked(supabase.rpc).mockImplementation(async (fn: string) => {
      if (fn === 'get_qr_menu') {
        return {
          data: null,
          error: { message: 'Could not find the function public.get_qr_menu without parameters in the schema cache' }
        } as any
      }
      if (fn === 'get_menu_items') {
        return {
          data: [
            { id: 'real-1', name: 'Island Burger Solo', price: 109, category: 'Snack', is_active: true, has_spicy: true },
            { id: 'real-2', name: 'Mango Shake', price: 89, category: 'Drink', is_active: true, has_spicy: false }
          ],
          error: null
        } as any
      }
      return { data: null, error: { message: `unexpected rpc ${fn}` } } as any
    })

    const items = await customerQrService.getMenu()

    expect(supabase.rpc).toHaveBeenCalledWith('get_menu_items')
    expect(items.map((item) => item.name)).toEqual(['Island Burger Solo', 'Mango Shake'])
    expect(items.some((item) => item.name === 'Island Burger' && item.price === 150)).toBe(false)
  })

  it('uploads a GCash screenshot without upsert so anonymous customers can submit', async () => {
    const upload = vi.fn().mockResolvedValue({ data: { path: 'tok-g-proof.png' }, error: null })
    vi.mocked(supabase.storage.from).mockReturnValue({ upload } as any)
    vi.mocked(supabase.rpc)
      .mockResolvedValueOnce({ data: null, error: null } as any)
      .mockResolvedValueOnce({
        data: {
          token: 'tok-g',
          payment_status: 'pending_review',
          payment_method: 'gcash',
          status: 'pending'
        },
        error: null
      } as any)

    const file = new File(['proof'], 'proof.png', { type: 'image/png' })
    const ticket = await customerQrService.submitGcashProof('tok-g', file)

    expect(supabase.storage.from).toHaveBeenCalledWith('qr-payment-proofs')
    expect(upload).toHaveBeenCalledWith(expect.stringContaining('tok-g'), file, { upsert: false })
    expect(ticket.payment_status).toBe('pending_review')
  })

  it('opens the mock cart from the live store session when QR RPCs are missing', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({
      data: null,
      error: { message: 'Could not find the function public.get_qr_place(p_slug) in the schema cache' }
    } as any)
    getActiveSession.mockResolvedValue({ id: 's1', closed_at: null })

    const place = await customerQrService.getPlace('cart')

    expect(place?.store_open).toBe(true)
  })
})
