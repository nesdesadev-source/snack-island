import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../src/supabase', () => ({
  supabase: {
    from: vi.fn(),
    rpc: vi.fn(),
    storage: { from: vi.fn() }
  }
}))

import { qrPlaceService } from '../../src/services/qrPlaceService'
import { supabase } from '../../src/supabase'

describe('qrPlaceService', () => {
  beforeEach(() => {
    vi.mocked(supabase.from).mockReset()
  })

  it('adds N&F Guesthouse with slug nf-guesthouse', async () => {
    const insert = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({
          data: { id: 'p1', name: 'N&F Guesthouse', slug: 'nf-guesthouse', is_active: true },
          error: null
        })
      })
    })
    vi.mocked(supabase.from).mockReturnValue({ insert } as any)

    const place = await qrPlaceService.addPlace('N&F Guesthouse')

    expect(supabase.from).toHaveBeenCalledWith('qr_places')
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      name: 'N&F Guesthouse',
      slug: 'nf-guesthouse'
    }))
    expect(place.slug).toBe('nf-guesthouse')
  })

  it('lists only active places', async () => {
    const eq = vi.fn().mockReturnValue({
      order: vi.fn().mockResolvedValue({
        data: [{ id: 'cart', name: 'Cart', slug: 'cart', is_active: true }],
        error: null
      })
    })
    const select = vi.fn().mockReturnValue({ eq })
    vi.mocked(supabase.from).mockReturnValue({ select } as any)

    const places = await qrPlaceService.listPlaces()

    expect(eq).toHaveBeenCalledWith('is_active', true)
    expect(places).toHaveLength(1)
  })
})
