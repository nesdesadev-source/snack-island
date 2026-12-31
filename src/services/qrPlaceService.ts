import { supabase } from '../supabase'
import type { QrPlace } from '../models/QrOrdering'
import { slugFromPlaceName } from '../modules/qr/qrOrderingUtils'
import { qrLocalBackend } from '../modules/qr/qrLocalBackend'
import { withLocalFallback } from '../modules/qr/qrFallback'
import { resolveShopGcashQrUrl } from '../modules/qr/qrGcashUrl'

export const qrPlaceService = {
  async listPlaces(): Promise<QrPlace[]> {
    return withLocalFallback(async () => {
      const { data, error } = await supabase.from('qr_places').select('id, name, slug, is_active').eq('is_active', true).order('name')
      if (error) throw error
      return (data || []) as QrPlace[]
    }, () => qrLocalBackend.listPlaces())
  },

  async addPlace(name: string): Promise<QrPlace> {
    return withLocalFallback(async () => {
      const { data, error } = await supabase
        .from('qr_places')
        .insert({ name, slug: slugFromPlaceName(name), is_active: true })
        .select('id, name, slug, is_active')
        .single()
      if (error) throw error
      return data as QrPlace
    }, () => qrLocalBackend.addPlace(name))
  },

  async renamePlace(id: string, name: string): Promise<QrPlace> {
    return withLocalFallback(async () => {
      const { data, error } = await supabase
        .from('qr_places')
        .update({ name, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select('id, name, slug, is_active')
        .single()
      if (error) throw error
      return data as QrPlace
    }, () => qrLocalBackend.renamePlace(id, name))
  },

  async deletePlace(id: string): Promise<void> {
    return withLocalFallback(async () => {
      const { error } = await supabase.from('qr_places').update({ is_active: false }).eq('id', id)
      if (error) throw error
    }, () => qrLocalBackend.deletePlace(id))
  },

  async getGcashQrUrl(): Promise<string | null> {
    return withLocalFallback(async () => {
      const { data, error } = await supabase.rpc('get_shop_gcash_qr')
      if (error) throw error
      return resolveShopGcashQrUrl((data as string | null) ?? null)
    }, () => qrLocalBackend.getGcashQrUrl())
  },

  async saveGcashQr(file: File): Promise<string> {
    return withLocalFallback(async () => {
      const path = `gcash-qr-${Date.now()}-${file.name}`
      const upload = await supabase.storage.from('shop-gcash-qr').upload(path, file, { upsert: true })
      if (upload.error) throw upload.error
      const { error } = await supabase.from('shop_settings').update({ gcash_qr_path: path }).eq('id', 'default')
      if (error) throw error
      return resolveShopGcashQrUrl(path) || path
    }, () => {
      const url = URL.createObjectURL(file)
      qrLocalBackend.saveGcashQr(url)
      return url
    })
  }
}
