/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import Queuing from '../../src/components/Queuing.vue'
import { qrPlaceService } from '../../src/services/qrPlaceService'
import QRCode from 'qrcode'

const places = [
  { id: 'cart', name: 'Cart', slug: 'cart', is_active: true },
  { id: 'nf', name: 'N&F Guesthouse', slug: 'nf-guesthouse', is_active: true }
]

const addPlace = vi.fn(async (name: string) => {
  const place = { id: 'new', name, slug: 'nf-guesthouse', is_active: true }
  places.push(place)
  return place
})
const renamePlace = vi.fn(async (id: string, name: string) => {
  const place = places.find((row) => row.id === id)!
  place.name = name
  return place
})
const deletePlace = vi.fn(async (id: string) => {
  const place = places.find((row) => row.id === id)
  if (place) place.is_active = false
})

vi.mock('../../src/services/qrPlaceService', () => ({
  qrPlaceService: {
    listPlaces: vi.fn(async () => places.filter((place) => place.is_active)),
    addPlace: (...args: unknown[]) => addPlace(...(args as [string])),
    renamePlace: (...args: unknown[]) => renamePlace(...(args as [string, string])),
    deletePlace: (...args: unknown[]) => deletePlace(...(args as [string])),
    getGcashQrUrl: vi.fn(async () => 'https://cdn.example/gcash.png'),
    saveGcashQr: vi.fn(async () => 'https://cdn.example/gcash-new.png')
  }
}))

vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn(async () => 'data:image/png;base64,qr') }
}))

async function mountPage() {
  const el = document.createElement('div')
  const app = createApp(Queuing)
  app.mount(el)
  await Promise.resolve()
  await nextTick()
  await Promise.resolve()
  await nextTick()
  return { el, app }
}

describe('Queuing', () => {
  beforeEach(() => {
    places.splice(0, places.length,
      { id: 'cart', name: 'Cart', slug: 'cart', is_active: true },
      { id: 'nf', name: 'N&F Guesthouse', slug: 'nf-guesthouse', is_active: true }
    )
    addPlace.mockClear()
    renamePlace.mockClear()
    deletePlace.mockClear()
    vi.mocked(qrPlaceService.saveGcashQr).mockClear()
    vi.mocked(qrPlaceService.saveGcashQr).mockResolvedValue('https://cdn.example/gcash-new.png')
    vi.stubGlobal('confirm', vi.fn(() => true))
  })

  it('adds N&F Guesthouse and shows /q/nf-guesthouse', async () => {
    places.splice(0, places.length, { id: 'cart', name: 'Cart', slug: 'cart', is_active: true })
    const { el } = await mountPage()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Add place')?.click()
    await nextTick()
    const input = el.querySelector('input[placeholder="N&F Guesthouse"]') as HTMLInputElement
    input.value = 'N&F Guesthouse'
    input.dispatchEvent(new Event('input'))
    await nextTick()
    expect(el.textContent).toContain('/q/nf-guesthouse')
    ;[...el.querySelectorAll('button')].filter((btn) => btn.textContent === 'Add place').at(-1)?.click()
    await Promise.resolve()
    await nextTick()
    await Promise.resolve()
    await nextTick()
    expect(addPlace).toHaveBeenCalledWith('N&F Guesthouse')
    expect(el.textContent).toContain('/q/nf-guesthouse')
  })

  it('renames a place and keeps the slug', async () => {
    const { el } = await mountPage()
    const row = [...el.querySelectorAll('.place-row')].find((node) => node.textContent?.includes('N&F Guesthouse'))
    ;[...(row?.querySelectorAll('button') || [])].find((btn) => btn.textContent === 'Rename')?.click()
    await nextTick()
    const input = el.querySelector('input[aria-label="Place name"]') as HTMLInputElement
    input.value = 'NF House'
    input.dispatchEvent(new Event('input'))
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Save')?.click()
    await Promise.resolve()
    await nextTick()
    expect(renamePlace).toHaveBeenCalledWith('nf', 'NF House')
    expect(el.textContent).toContain('NF House')
    expect(el.textContent).toContain('/q/nf-guesthouse')
  })

  it('asks for confirmation before deleting a QR', async () => {
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    const { el } = await mountPage()
    const row = [...el.querySelectorAll('.place-row')].find((node) => node.textContent?.includes('Cart'))
    ;[...(row?.querySelectorAll('button') || [])].find((btn) => btn.textContent === 'Delete')?.click()
    await nextTick()
    expect(confirm).toHaveBeenCalled()
    expect(deletePlace).not.toHaveBeenCalled()
  })

  it('shows the uploaded shop GCash image instead of encoding its URL', async () => {
    const { el } = await mountPage()
    const row = [...el.querySelectorAll('.place-row')].find((node) => node.textContent?.includes('Shop GCash QR'))
    ;[...(row?.querySelectorAll('button') || [])].find((btn) => btn.textContent === 'Show QR')?.click()
    await Promise.resolve()
    await nextTick()
    await Promise.resolve()
    await nextTick()
    const image = el.querySelector('img[alt="QR code"]') as HTMLImageElement
    expect(image?.getAttribute('src')).toBe('https://cdn.example/gcash.png')
    expect(QRCode.toDataURL).not.toHaveBeenCalledWith('https://cdn.example/gcash.png')
  })

  it('saves a new shop GCash QR from the Change GCash QR modal', async () => {
    const { el } = await mountPage()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Change QR')?.click()
    await nextTick()
    const input = el.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File(['qr'], 'gcash.png', { type: 'image/png' })
    Object.defineProperty(input, 'files', { value: [file] })
    input.dispatchEvent(new Event('change'))
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Save')?.click()
    await Promise.resolve()
    await nextTick()
    await Promise.resolve()
    await nextTick()
    expect(qrPlaceService.saveGcashQr).toHaveBeenCalledWith(file)
    expect(el.textContent).not.toContain('Change GCash QR')
  })

  it('shows an error when saving the shop GCash QR fails', async () => {
    vi.mocked(qrPlaceService.saveGcashQr).mockRejectedValueOnce(new Error('new row violates row-level security policy'))
    const { el } = await mountPage()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Change QR')?.click()
    await nextTick()
    const input = el.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File(['qr'], 'gcash.png', { type: 'image/png' })
    Object.defineProperty(input, 'files', { value: [file] })
    input.dispatchEvent(new Event('change'))
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Save')?.click()
    await Promise.resolve()
    await nextTick()
    await Promise.resolve()
    await nextTick()
    expect(el.textContent).toContain('Change GCash QR')
    expect(el.textContent).toContain('new row violates row-level security policy')
  })
})
