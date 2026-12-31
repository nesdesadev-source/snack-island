import { supabase } from '../../supabase'

export function resolveShopGcashQrUrl(path: string | null): string | null {
  if (!path) return null
  if (/^(https?:|blob:|data:)/i.test(path)) return path
  const { data } = supabase.storage.from('shop-gcash-qr').getPublicUrl(path)
  return data.publicUrl || path
}
