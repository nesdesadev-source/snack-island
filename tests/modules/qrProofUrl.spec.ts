import { describe, expect, it, vi } from 'vitest'

vi.mock('../../src/supabase', () => ({
  supabase: {
    storage: { from: vi.fn() }
  }
}))

import { resolveQrProofUrl } from '../../src/modules/qr/qrProofUrl'
import { supabase } from '../../src/supabase'

describe('qrProofUrl', () => {
  it('returns a signed URL for a stored GCash screenshot path', async () => {
    const createSignedUrl = vi.fn().mockResolvedValue({
      data: { signedUrl: 'https://cdn.example/signed-proof.png' },
      error: null
    })
    vi.mocked(supabase.storage.from).mockReturnValue({ createSignedUrl } as any)

    const url = await resolveQrProofUrl('tok-g-proof.png')

    expect(supabase.storage.from).toHaveBeenCalledWith('qr-payment-proofs')
    expect(createSignedUrl).toHaveBeenCalledWith('tok-g-proof.png', 600)
    expect(url).toBe('https://cdn.example/signed-proof.png')
  })
})
