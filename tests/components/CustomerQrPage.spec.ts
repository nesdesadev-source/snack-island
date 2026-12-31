/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

async function settle() {
  await Promise.resolve()
  await nextTick()
  await Promise.resolve()
  await nextTick()
}
import { createMemoryHistory, createRouter } from 'vue-router'
import CustomerQrPage from '../../src/components/CustomerQrPage.vue'
import App from '../../src/App.vue'

const getPlace = vi.fn()
const getMenu = vi.fn()
const createCashOrder = vi.fn()
const createGcashOrder = vi.fn()
const getTicket = vi.fn()
const withdraw = vi.fn()
const submitGcashProof = vi.fn()
const getGcashQrUrl = vi.fn()

vi.mock('../../src/services/customerQrService', () => ({
  customerQrService: {
    getPlace: (...args: unknown[]) => getPlace(...args),
    getMenu: (...args: unknown[]) => getMenu(...args),
    createCashOrder: (...args: unknown[]) => createCashOrder(...args),
    createGcashOrder: (...args: unknown[]) => createGcashOrder(...args),
    getTicket: (...args: unknown[]) => getTicket(...args),
    withdraw: (...args: unknown[]) => withdraw(...args),
    submitGcashProof: (...args: unknown[]) => submitGcashProof(...args),
    getGcashQrUrl: (...args: unknown[]) => getGcashQrUrl(...args)
  }
}))

vi.mock('../../src/services/authService', () => ({
  authService: {
    getCurrentUser: vi.fn(() => null),
    signOut: vi.fn()
  }
}))

vi.mock('../../src/assets/logo.png', () => ({ default: 'logo.png' }))

const memory = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (key: string) => memory.get(key) ?? null,
  setItem: (key: string, value: string) => { memory.set(key, value) },
  removeItem: (key: string) => { memory.delete(key) },
  clear: () => { memory.clear() }
})

const menu = [
  { id: 'gf', name: 'Group Fries', price: 99, category: 'Side', is_active: true },
  { id: 'sf', name: 'Solo Fries', price: 49, category: 'Side', is_active: true },
  { id: 'ib', name: 'Island Burger', price: 150, category: 'Snack', is_active: true, has_spicy: true }
]

async function mountPage(slug = 'cart') {
  const el = document.createElement('div')
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/q/:slug', component: CustomerQrPage }]
  })
  await router.push(`/q/${slug}`)
  await router.isReady()
  const app = createApp(CustomerQrPage)
  app.use(router)
  app.mount(el)
  await settle()
  return { el, app }
}

describe('CustomerQrPage', () => {
  beforeEach(() => {
    localStorage.clear()
    getPlace.mockReset()
    getMenu.mockReset()
    createCashOrder.mockReset()
    getTicket.mockReset()
    withdraw.mockReset()
    getMenu.mockResolvedValue(menu)
    getGcashQrUrl.mockResolvedValue(null)
  })

  it('shows Cart is closed when the store day is closed', async () => {
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: false })
    const { el } = await mountPage()
    expect(el.textContent).toContain('Cart is closed')
  })

  it('shows that the QR is not available for an unknown slug', async () => {
    getPlace.mockResolvedValue(null)
    const { el } = await mountPage('missing')
    expect(el.textContent?.toLowerCase()).toContain('not available')
  })

  it('shows live menu names and prices from the loaded menu', async () => {
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: true })
    getMenu.mockResolvedValue([
      { id: 'real-1', name: 'Island Burger Solo', price: 109, category: 'Snack', is_active: true, has_spicy: true },
      { id: 'real-2', name: 'Mango Shake', price: 89, category: 'Drink', is_active: true }
    ])
    const { el } = await mountPage()
    const plus = el.querySelector('[aria-label="Add order"]') as HTMLButtonElement
    plus.click()
    await nextTick()
    expect(el.textContent).toContain('Island Burger Solo')
    expect(el.textContent).toContain('₱109')
    expect(el.textContent).not.toContain('Cheese Burger')
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Drinks')?.click()
    await nextTick()
    expect(el.textContent).toContain('Mango Shake')
    expect(el.textContent).toContain('₱89')
  })

  it('shows the empty order placeholder', async () => {
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: true })
    const { el } = await mountPage()
    expect(el.textContent).toContain('No items yet')
  })

  it('shows a green plus with no filled background', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/CustomerQrPage.vue'), 'utf8')
    const plusRule = source.match(/\.header-plus\s*\{[^}]+\}/)?.[0] ?? ''
    expect(plusRule).toMatch(/background:\s*transparent/)
    expect(plusRule).toMatch(/color:\s*#0e3b2e/)
    expect(plusRule).toMatch(/padding:\s*0/)
    expect(source).not.toMatch(/\.header-plus[^{]*\{[^}]*background:\s*#0e3b2e/)
    expect(source).not.toMatch(/\.qr-page \.header-plus[^{]*\{[^}]*background:\s*#0e3b2e/)
  })

  it('keeps the menu close button on the same row as Add to order', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/CustomerQrPage.vue'), 'utf8')
    const headRule = source.match(/\.menu-sheet-head\s*\{[^}]+\}/)?.[0] ?? ''
    const closeRule = source.match(/\.menu-close\s*\{[^}]+\}/)?.[0] ?? ''
    expect(headRule).toMatch(/display:\s*flex/)
    expect(headRule).toMatch(/justify-content:\s*space-between/)
    expect(headRule).toMatch(/align-items:\s*center/)
    expect(closeRule).toMatch(/padding:\s*0/)
    expect(closeRule).toMatch(/display:\s*flex/)
  })

  it('opens Add to order as a centered modal', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/CustomerQrPage.vue'), 'utf8')
    const modalRule = source.match(/\.menu-modal\s*\{[^}]+\}/)?.[0] ?? ''
    const sheetRule = source.match(/\.menu-sheet\s*\{[^}]+\}/)?.[0] ?? ''
    expect(modalRule).toMatch(/align-items:\s*center/)
    expect(modalRule).toMatch(/justify-content:\s*center/)
    expect(sheetRule).toMatch(/border-radius:\s*22px/)
    expect(source).not.toMatch(/\.menu-modal[^{]*\{[^}]*align-items:\s*flex-end/)
  })

  it('opens Regular or Spicy as a centered modal', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/CustomerQrPage.vue'), 'utf8')
    const modalRule = source.match(/\.spicy-modal\s*\{[^}]+\}/)?.[0] ?? ''
    const sheetRule = source.match(/\.spicy-sheet\s*\{[^}]+\}/)?.[0] ?? ''
    expect(modalRule).toMatch(/align-items:\s*center/)
    expect(modalRule).toMatch(/justify-content:\s*center/)
    expect(sheetRule).toMatch(/border-radius:\s*22px/)
    expect(modalRule).not.toMatch(/align-items:\s*flex-end/)
  })

  it('gives the customer modals a minimalist green look', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/CustomerQrPage.vue'), 'utf8')
    const menuSheet = source.match(/\.menu-sheet\s*\{[^}]+\}/)?.[0] ?? ''
    const spicySheet = source.match(/\.spicy-sheet\s*\{[^}]+\}/)?.[0] ?? ''
    const menuTitle = source.match(/\.menu-sheet-head h2\s*\{[^}]+\}/)?.[0] ?? ''
    const spicyTitle = source.match(/\.spicy-sheet h2\s*\{[^}]+\}/)?.[0] ?? ''
    expect(menuSheet).toMatch(/border:\s*1px solid #0e3b2e/)
    expect(spicySheet).toMatch(/border:\s*1px solid #0e3b2e/)
    expect(menuTitle).toMatch(/color:\s*#0e3b2e/)
    expect(spicyTitle).toMatch(/color:\s*#0e3b2e/)
  })

  it('hides Add to order while Regular or Spicy is open', async () => {
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: true })
    const { el } = await mountPage()
    const plus = el.querySelector('[aria-label="Add order"]') as HTMLButtonElement
    plus.click()
    await nextTick()
    ;[...el.querySelectorAll('.pick-item')].find((row) => row.textContent?.includes('Island Burger'))?.dispatchEvent(new Event('click'))
    await nextTick()
    expect(el.textContent).toContain('Island Burger')
    expect([...el.querySelectorAll('button')].some((btn) => btn.textContent === 'Regular')).toBe(true)
    expect(el.querySelector('[aria-label="Close menu"]')).toBeNull()
  })

  it('puts the burger title on the left and drops Regular or Spicy?', async () => {
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: true })
    const { el } = await mountPage()
    const plus = el.querySelector('[aria-label="Add order"]') as HTMLButtonElement
    plus.click()
    await nextTick()
    ;[...el.querySelectorAll('.pick-item')].find((row) => row.textContent?.includes('Island Burger'))?.dispatchEvent(new Event('click'))
    await nextTick()
    const source = readFileSync(resolve(process.cwd(), 'src/components/CustomerQrPage.vue'), 'utf8')
    const titleRule = source.match(/\.spicy-sheet h2\s*\{[^}]+\}/)?.[0] ?? ''
    expect(el.querySelector('.spicy-sheet')?.textContent).not.toContain('Regular or Spicy?')
    expect(titleRule).toMatch(/text-align:\s*left/)
    expect(source).toMatch(/\.spicy-choices\s*\{[^}]*grid-template-columns:\s*1fr 1fr/)
  })

  it('stretches Regular and Spicy across the modal', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/CustomerQrPage.vue'), 'utf8')
    expect(source).toMatch(/\.spicy-choices\s*\{[^}]*grid-template-columns:\s*1fr 1fr/)
    expect(source).toMatch(/\.spicy-choices button\s*\{[^}]*width:\s*100%/)
  })

  it('keeps the total to pay box inside the payment screens', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/CustomerQrPage.vue'), 'utf8')
    const totalRule = source.match(/\.total-box\s*\{[^}]+\}/)?.[0] ?? ''
    expect(totalRule).toMatch(/box-sizing:\s*border-box/)
    expect(totalRule).toMatch(/max-width:\s*100%/)
  })

  it('keeps the burger note field inside the modal', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/CustomerQrPage.vue'), 'utf8')
    const noteRule = source.match(/\.spicy-note\s*\{[^}]+\}/)?.[0] ?? ''
    expect(noteRule).toMatch(/box-sizing:\s*border-box/)
    expect(noteRule).toMatch(/max-width:\s*100%/)
  })

  it('adds a burger note from the spicy modal onto the cart', async () => {
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: true })
    const { el } = await mountPage()
    const plus = el.querySelector('[aria-label="Add order"]') as HTMLButtonElement
    plus.click()
    await nextTick()
    ;[...el.querySelectorAll('.pick-item')].find((row) => row.textContent?.includes('Island Burger'))?.dispatchEvent(new Event('click'))
    await nextTick()
    const note = el.querySelector('textarea[aria-label="Burger note"]') as HTMLTextAreaElement
    expect(note).toBeTruthy()
    const choices = el.querySelector('.spicy-choices') as HTMLElement
    expect(note.compareDocumentPosition(choices) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    note.value = 'No ketchup'
    note.dispatchEvent(new Event('input'))
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Regular')?.click()
    await nextTick()
    expect(el.textContent).toContain('No ketchup')
  })

  it('centers Regular or Spicy and lets the customer close it', async () => {
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: true })
    const { el } = await mountPage()
    const plus = el.querySelector('[aria-label="Add order"]') as HTMLButtonElement
    plus.click()
    await nextTick()
    ;[...el.querySelectorAll('.pick-item')].find((row) => row.textContent?.includes('Island Burger'))?.dispatchEvent(new Event('click'))
    await nextTick()
    const source = readFileSync(resolve(process.cwd(), 'src/components/CustomerQrPage.vue'), 'utf8')
    const sheetRule = source.match(/\.spicy-sheet\s*\{[^}]+\}/)?.[0] ?? ''
    expect(sheetRule).toMatch(/max-width:\s*280px/)
    expect(sheetRule).not.toMatch(/width:\s*100%/)
    const close = el.querySelector('[aria-label="Close spicy choice"]') as HTMLButtonElement
    expect(close).toBeTruthy()
    close.click()
    await nextTick()
    expect(el.querySelector('.spicy-sheet')).toBeNull()
    expect(el.querySelector('[aria-label="Close menu"]')).toBeTruthy()
    expect(el.textContent).not.toContain('Island Burger ×')
  })

  it('locks the customer page to a mobile viewport even in desktop mode', async () => {
    document.querySelectorAll('meta[name="viewport"]').forEach((node) => node.remove())
    const meta = document.createElement('meta')
    meta.setAttribute('name', 'viewport')
    meta.setAttribute('content', 'width=device-width, initial-scale=1.0, viewport-fit=cover')
    document.head.appendChild(meta)
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: true })
    const { app } = await mountPage()
    const locked = document.querySelector('meta[name="viewport"]')
    const content = locked?.getAttribute('content') || ''
    const width = Number(content.match(/width=(\d+)/)?.[1])
    expect(content).not.toContain('device-width')
    expect(width).toBeGreaterThanOrEqual(320)
    expect(width).toBeLessThanOrEqual(430)
    expect(content).toContain('maximum-scale=1')
    app.unmount()
    expect(document.querySelector('meta[name="viewport"]')?.getAttribute('content')).toContain('width=device-width')
    meta.remove()
  })

  it('keeps the customer layout at phone width', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/CustomerQrPage.vue'), 'utf8')
    const pageRule = source.match(/\.qr-page\s*\{[^}]+\}/)?.[0] ?? ''
    const phoneRule = source.match(/\.phone\s*\{[^}]+\}/)?.[0] ?? ''
    expect(pageRule).toMatch(/justify-content:\s*center/)
    expect(phoneRule).toMatch(/width:\s*100%/)
    expect(phoneRule).toMatch(/max-width:\s*430px/)
  })

  it('keeps the empty cart footer on screen without page scroll', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/CustomerQrPage.vue'), 'utf8')
    const pageRule = source.match(/\.qr-page\s*\{[^}]+\}/)?.[0] ?? ''
    const phoneRule = source.match(/\.phone\s*\{[^}]+\}/)?.[0] ?? ''
    const bodyRule = source.match(/\.phone-body\s*\{[^}]+\}/)?.[0] ?? ''
    const emptyRule = source.match(/\.empty-order\s*\{[^}]+\}/)?.[0] ?? ''
    expect(pageRule).toMatch(/height:\s*100dvh/)
    expect(pageRule).toMatch(/overflow:\s*hidden/)
    expect(phoneRule).toMatch(/height:\s*100%/)
    expect(bodyRule).toMatch(/min-height:\s*0/)
    expect(emptyRule).not.toMatch(/min-height:\s*280px/)
  })

  it('adds 2 take-out boxes for Group Fries and Island Burger, not Solo Fries', async () => {
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: true })
    const { el } = await mountPage()
    const plus = el.querySelector('[aria-label="Add order"]') as HTMLButtonElement
    plus.click()
    await nextTick()
    const meals = [...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Meals') as HTMLButtonElement
    meals.click()
    await nextTick()
    ;[...el.querySelectorAll('.pick-item')].find((row) => row.textContent?.includes('Group Fries'))?.dispatchEvent(new Event('click'))
    await nextTick()
    plus.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Meals')?.click()
    await nextTick()
    ;[...el.querySelectorAll('.pick-item')].find((row) => row.textContent?.includes('Solo Fries'))?.dispatchEvent(new Event('click'))
    await nextTick()
    plus.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Burgers')?.click()
    await nextTick()
    ;[...el.querySelectorAll('.pick-item')].find((row) => row.textContent?.includes('Island Burger'))?.dispatchEvent(new Event('click'))
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Regular')?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent?.includes('Take out'))?.click()
    await nextTick()
    expect(el.textContent).toContain('Take-out boxes ×2')
  })

  it('lets the customer go back from How will you pay to the cart', async () => {
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: true })
    const { el } = await mountPage()
    const plus = el.querySelector('[aria-label="Add order"]') as HTMLButtonElement
    plus.click()
    await nextTick()
    ;[...el.querySelectorAll('.pick-item')].find((row) => row.textContent?.includes('Island Burger'))?.dispatchEvent(new Event('click'))
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Regular')?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Proceed to payment')?.click()
    await nextTick()
    expect(el.textContent).toContain('How will you pay?')
    const back = [...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Back to order')
    expect(back).toBeTruthy()
    back?.click()
    await nextTick()
    expect(el.textContent).toContain('Island Burger')
    expect(el.textContent).toContain('Proceed to payment')
    expect(createCashOrder).not.toHaveBeenCalled()
    expect(withdraw).not.toHaveBeenCalled()
  })

  it('places Back to order lower on How will you pay', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/CustomerQrPage.vue'), 'utf8')
    expect(source).toMatch(/class="back choose-back"/)
    expect(source).toMatch(/\.choose-back\s*\{[^}]*margin-top:\s*28px/)
  })

  it('shows an error on How will you pay if creating the ticket fails', async () => {
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: true })
    createCashOrder.mockRejectedValue(new Error('crypto.randomUUID is not a function'))
    const { el } = await mountPage()
    const plus = el.querySelector('[aria-label="Add order"]') as HTMLButtonElement
    plus.click()
    await nextTick()
    ;[...el.querySelectorAll('.pick-item')].find((row) => row.textContent?.includes('Island Burger'))?.dispatchEvent(new Event('click'))
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Regular')?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Proceed to payment')?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent?.includes('Cash'))?.click()
    await settle()
    expect(el.textContent).toContain('How will you pay?')
    expect(el.textContent).toMatch(/could not|try again|failed/i)
  })

  it('shows a 4-digit pay code after cash proceed, and Back withdraws', async () => {
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: true })
    createCashOrder.mockResolvedValue({
      token: 'tok-1',
      slug: 'cart',
      place_name: 'Cart',
      pay_code: '4821',
      payment_method: 'cash',
      payment_status: 'unpaid',
      order_number: null,
      fulfillment: 'dine_in',
      items: [{ name: 'Island Burger', quantity: 1, price: 150 }],
      total_amount: 150,
      status: 'pending'
    })
    const { el } = await mountPage()
    const plus = el.querySelector('[aria-label="Add order"]') as HTMLButtonElement
    plus.click()
    await nextTick()
    ;[...el.querySelectorAll('.pick-item')].find((row) => row.textContent?.includes('Island Burger'))?.dispatchEvent(new Event('click'))
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Regular')?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Proceed to payment')?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent?.includes('Cash'))?.click()
    await nextTick()
    await nextTick()
    expect(el.textContent).toContain('4821')
    expect(createCashOrder).toHaveBeenCalledWith(expect.objectContaining({
      items: [expect.objectContaining({ menu_id: 'ib', subtotal: 150 })]
    }))
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Back to order')?.click()
    await nextTick()
    expect(withdraw).toHaveBeenCalledWith('tok-1')
  })

  it('places GCash Submit and Back lower on the payment screen', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/CustomerQrPage.vue'), 'utf8')
    expect(source).toMatch(/\.gcash-actions\s*\{[^}]*margin-top:\s*28px/)
  })

  it('keeps the shop GCash QR small and unstretched on the phone', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/CustomerQrPage.vue'), 'utf8')
    const rule = source.match(/\.gcash-qr-img\s*\{[^}]+\}/)?.[0] ?? ''
    expect(rule).toMatch(/max-width:\s*100%/)
    expect(rule).toMatch(/max-height:\s*240px/)
    expect(rule).toMatch(/height:\s*auto/)
    expect(rule).toMatch(/object-fit:\s*contain/)
  })

  it('places GCash Submit and Back side by side', async () => {
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: true })
    createGcashOrder.mockResolvedValue({
      token: 'tok-g',
      slug: 'cart',
      place_name: 'Cart',
      pay_code: null,
      payment_method: 'gcash',
      payment_status: 'unpaid',
      order_number: null,
      fulfillment: 'dine_in',
      items: [{ name: 'Island Burger', quantity: 1, price: 150, menu_id: 'ib', subtotal: 150 }],
      total_amount: 150,
      status: 'pending'
    })
    const { el } = await mountPage()
    const plus = el.querySelector('[aria-label="Add order"]') as HTMLButtonElement
    plus.click()
    await nextTick()
    ;[...el.querySelectorAll('.pick-item')].find((row) => row.textContent?.includes('Island Burger'))?.dispatchEvent(new Event('click'))
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Regular')?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent?.includes('Proceed to payment'))?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent?.includes('GCash'))?.click()
    await settle()
    const submit = [...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Submit')
    const back = [...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Back')
    expect(submit?.parentElement).toBe(back?.parentElement)
    expect(submit?.parentElement?.classList.contains('gcash-actions')).toBe(true)
    expect([...(submit?.parentElement?.querySelectorAll('button') ?? [])].map((btn) => btn.textContent)).toEqual(['Back', 'Submit'])
    const source = readFileSync(resolve(process.cwd(), 'src/components/CustomerQrPage.vue'), 'utf8')
    const rowRule = source.match(/\.gcash-actions\s*\{[^}]+\}/)?.[0] ?? ''
    expect(rowRule).toMatch(/display:\s*(flex|grid)/)
    expect(rowRule).toMatch(/grid-template-columns:\s*1fr 1fr|flex-direction:\s*row/)
  })

  it('shows the pay code on the GCash payment screen', async () => {
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: true })
    createGcashOrder.mockResolvedValue({
      token: 'tok-g-code',
      slug: 'cart',
      place_name: 'Cart',
      pay_code: '5930',
      payment_method: 'gcash',
      payment_status: 'unpaid',
      order_number: null,
      fulfillment: 'dine_in',
      items: [{ name: 'Island Burger', quantity: 1, price: 150, menu_id: 'ib', subtotal: 150 }],
      total_amount: 150,
      status: 'pending'
    })
    const { el } = await mountPage()
    const plus = el.querySelector('[aria-label="Add order"]') as HTMLButtonElement
    plus.click()
    await nextTick()
    ;[...el.querySelectorAll('.pick-item')].find((row) => row.textContent?.includes('Island Burger'))?.dispatchEvent(new Event('click'))
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Regular')?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent?.includes('Proceed to payment'))?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent?.includes('GCash'))?.click()
    await settle()
    expect(el.textContent).toContain('5930')
  })

  it('withdraws an unpaid GCash ticket when the customer goes Back', async () => {
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: true })
    createGcashOrder.mockResolvedValue({
      token: 'tok-g',
      slug: 'cart',
      place_name: 'Cart',
      pay_code: null,
      payment_method: 'gcash',
      payment_status: 'unpaid',
      order_number: null,
      fulfillment: 'dine_in',
      items: [{ name: 'Island Burger', quantity: 1, price: 150, menu_id: 'ib', subtotal: 150 }],
      total_amount: 150,
      status: 'pending'
    })
    const { el } = await mountPage()
    const plus = el.querySelector('[aria-label="Add order"]') as HTMLButtonElement
    plus.click()
    await nextTick()
    ;[...el.querySelectorAll('.pick-item')].find((row) => row.textContent?.includes('Island Burger'))?.dispatchEvent(new Event('click'))
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Regular')?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent?.includes('Proceed to payment'))?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent?.includes('GCash'))?.click()
    await settle()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Back')?.click()
    await settle()
    expect(withdraw).toHaveBeenCalledWith('tok-g')
  })

  it('shows Paid when Back races a staff mark-paid', async () => {
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: true })
    createCashOrder.mockResolvedValue({
      token: 'tok-paid',
      slug: 'cart',
      place_name: 'Cart',
      pay_code: '4821',
      payment_method: 'cash',
      payment_status: 'unpaid',
      order_number: null,
      fulfillment: 'dine_in',
      items: [{ name: 'Island Burger', quantity: 1, price: 150, menu_id: 'ib', subtotal: 150 }],
      total_amount: 150,
      status: 'pending'
    })
    withdraw.mockRejectedValue(new Error('Ticket is no longer unpaid'))
    getTicket.mockResolvedValue({
      token: 'tok-paid',
      slug: 'cart',
      place_name: 'Cart',
      pay_code: '4821',
      payment_method: 'cash',
      payment_status: 'paid',
      order_number: 12848,
      fulfillment: 'dine_in',
      items: [],
      total_amount: 150,
      status: 'pending'
    })
    const { el } = await mountPage()
    const plus = el.querySelector('[aria-label="Add order"]') as HTMLButtonElement
    plus.click()
    await nextTick()
    ;[...el.querySelectorAll('.pick-item')].find((row) => row.textContent?.includes('Island Burger'))?.dispatchEvent(new Event('click'))
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Regular')?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent?.includes('Proceed to payment'))?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent?.includes('Cash'))?.click()
    await nextTick()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Back to order')?.click()
    await settle()
    expect(el.textContent).toContain('Paid')
    expect(el.textContent).toContain('12848')
  })

  it('shows that the GCash screenshot attached', async () => {
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: true })
    createGcashOrder.mockResolvedValue({
      token: 'tok-g3',
      slug: 'cart',
      place_name: 'Cart',
      pay_code: null,
      payment_method: 'gcash',
      payment_status: 'unpaid',
      order_number: null,
      fulfillment: 'dine_in',
      items: [{ name: 'Island Burger', quantity: 1, price: 150, menu_id: 'ib', subtotal: 150 }],
      total_amount: 150,
      status: 'pending'
    })
    const { el } = await mountPage()
    const plus = el.querySelector('[aria-label="Add order"]') as HTMLButtonElement
    plus.click()
    await nextTick()
    ;[...el.querySelectorAll('.pick-item')].find((row) => row.textContent?.includes('Island Burger'))?.dispatchEvent(new Event('click'))
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Regular')?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent?.includes('Proceed to payment'))?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent?.includes('GCash'))?.click()
    await settle()
    expect(el.textContent).toContain('Attach screenshot')
    expect(el.textContent).not.toContain('Screenshot attached')
    const submit = [...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Submit') as HTMLButtonElement
    expect(submit.disabled).toBe(true)
    const file = new File(['proof'], 'gcash-proof.png', { type: 'image/png' })
    const input = el.querySelector('input[type="file"]') as HTMLInputElement
    Object.defineProperty(input, 'files', { value: [file] })
    input.dispatchEvent(new Event('change'))
    await nextTick()
    expect(el.textContent).toContain('Screenshot attached')
    expect(el.textContent).toContain('gcash-proof.png')
    expect(submit.disabled).toBe(false)
  })

  it('makes GCash Submit look disabled until a screenshot is attached', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/components/CustomerQrPage.vue'), 'utf8')
    const rule = source.match(/\.gcash-actions \.primary:disabled\s*\{[^}]+\}/)?.[0] ?? ''
    expect(rule).toMatch(/opacity:\s*0\.[0-9]+/)
    expect(rule).toMatch(/cursor:\s*not-allowed/)
  })

  it('shows an error when GCash Submit fails', async () => {
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: true })
    createGcashOrder.mockResolvedValue({
      token: 'tok-g4',
      slug: 'cart',
      place_name: 'Cart',
      pay_code: null,
      payment_method: 'gcash',
      payment_status: 'unpaid',
      order_number: null,
      fulfillment: 'dine_in',
      items: [{ name: 'Island Burger', quantity: 1, price: 150, menu_id: 'ib', subtotal: 150 }],
      total_amount: 150,
      status: 'pending'
    })
    getTicket.mockResolvedValue({
      token: 'tok-g4',
      payment_status: 'unpaid',
      payment_method: 'gcash',
      status: 'pending'
    })
    submitGcashProof.mockRejectedValue(new Error('new row violates row-level security policy'))
    const { el } = await mountPage()
    const plus = el.querySelector('[aria-label="Add order"]') as HTMLButtonElement
    plus.click()
    await nextTick()
    ;[...el.querySelectorAll('.pick-item')].find((row) => row.textContent?.includes('Island Burger'))?.dispatchEvent(new Event('click'))
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Regular')?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent?.includes('Proceed to payment'))?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent?.includes('GCash'))?.click()
    await settle()
    const file = new File(['proof'], 'proof.png', { type: 'image/png' })
    const input = el.querySelector('input[type="file"]') as HTMLInputElement
    Object.defineProperty(input, 'files', { value: [file] })
    input.dispatchEvent(new Event('change'))
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Submit')?.click()
    await settle()
    expect(el.textContent).toContain('Could not submit the screenshot')
    expect(el.textContent).not.toContain('Staff are checking your GCash screenshot')
  })

  it('does not show Pending when GCash submit leaves the ticket unpaid', async () => {
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: true })
    createGcashOrder.mockResolvedValue({
      token: 'tok-g2',
      slug: 'cart',
      place_name: 'Cart',
      pay_code: null,
      payment_method: 'gcash',
      payment_status: 'unpaid',
      order_number: null,
      fulfillment: 'dine_in',
      items: [{ name: 'Island Burger', quantity: 1, price: 150, menu_id: 'ib', subtotal: 150 }],
      total_amount: 150,
      status: 'pending'
    })
    submitGcashProof.mockResolvedValue({
      token: 'tok-g2',
      payment_status: 'unpaid',
      payment_method: 'gcash',
      status: 'cancelled'
    })
    const { el } = await mountPage()
    const plus = el.querySelector('[aria-label="Add order"]') as HTMLButtonElement
    plus.click()
    await nextTick()
    ;[...el.querySelectorAll('.pick-item')].find((row) => row.textContent?.includes('Island Burger'))?.dispatchEvent(new Event('click'))
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Regular')?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent?.includes('Proceed to payment'))?.click()
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent?.includes('GCash'))?.click()
    await settle()
    const file = new File(['proof'], 'proof.png', { type: 'image/png' })
    const input = el.querySelector('input[type="file"]') as HTMLInputElement
    Object.defineProperty(input, 'files', { value: [file] })
    input.dispatchEvent(new Event('change'))
    await nextTick()
    ;[...el.querySelectorAll('button')].find((btn) => btn.textContent === 'Submit')?.click()
    await settle()
    expect(el.textContent).not.toContain('Staff are checking your GCash screenshot')
  })

  it('resumes an unpaid ticket from localStorage without creating another order', async () => {
    getPlace.mockResolvedValue({ id: '1', name: 'Cart', slug: 'cart', is_active: true, store_open: true })
    localStorage.setItem('si-qr-token:cart', 'tok-resume')
    getTicket.mockResolvedValue({
      token: 'tok-resume',
      slug: 'cart',
      place_name: 'Cart',
      pay_code: '0042',
      payment_method: 'cash',
      payment_status: 'unpaid',
      order_number: null,
      fulfillment: 'dine_in',
      items: [],
      total_amount: 150,
      status: 'pending'
    })
    const { el } = await mountPage()
    await settle()
    expect(el.textContent).toContain('0042')
    expect(createCashOrder).not.toHaveBeenCalled()
  })
})

describe('public QR route', () => {
  it('lets a logged-out visitor open /q/cart and hides the sidebar', async () => {
    const router = (await import('../../src/router')).default
    const { authService } = await import('../../src/services/authService')
    vi.mocked(authService.getCurrentUser).mockReturnValue(null)
    await router.push('/q/cart')
    expect(router.currentRoute.value.path).toBe('/q/cart')

    const el = document.createElement('div')
    const app = createApp(App)
    app.use(router)
    app.mount(el)
    await nextTick()
    expect(el.querySelector('.sidebar')).toBeNull()
  })
})
