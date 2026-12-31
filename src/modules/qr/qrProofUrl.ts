import { supabase } from '../../supabase'

export async function resolveQrProofUrl(path: string | null): Promise<string | null> {
  if (!path) return null
  if (/^(https?:|blob:|data:)/i.test(path)) return path
  const { data, error } = await supabase.storage.from('qr-payment-proofs').createSignedUrl(path, 600)
  if (error) throw error
  return data.signedUrl
}
