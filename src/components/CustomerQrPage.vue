<template>
  <div class="qr-page">
    <div class="phone">
      <div class="phone-top">
        <div>
          <div class="brand">SNACK ISLAND</div>
          <div class="place">{{ placeName }}</div>
        </div>
        <button
          v-if="view === 'menu'"
          class="header-plus"
          type="button"
          aria-label="Add order"
          @click="menuOpen = true"
        >+</button>
      </div>

      <div class="phone-body">
        <div v-if="view === 'closed'" class="center-state">
          <h2>Cart is closed</h2>
          <p>Snack Island is not taking orders right now.</p>
        </div>

        <div v-else-if="view === 'missing'" class="center-state">
          <h2>QR is not available</h2>
          <p>This QR is not available.</p>
        </div>

        <div v-else-if="view === 'menu'">
          <div v-if="cart.length === 0" class="empty-order">
            <strong>No items yet</strong>
            <p>Tap + to add from the menu.</p>
          </div>
          <div v-for="(item, index) in cart" :key="`${item.name}-${index}`" class="order-item">
            <div>
              <div class="item-name">{{ item.name }} ×{{ item.quantity }}</div>
              <div v-if="item.is_spicy" class="item-meta">Spicy</div>
              <div v-else-if="needsSpicy(item.name)" class="item-meta">Regular</div>
              <div v-if="item.note" class="item-note">{{ item.note }}</div>
              <div v-if="fulfillment === 'take_out' && item.needs_box" class="box-note">+₱10 box</div>
            </div>
            <div class="order-side">
              <div class="item-price">₱{{ item.price }}</div>
              <button class="remove-item" type="button" :aria-label="`Remove ${item.name}`" @click="removeItem(index)">×</button>
            </div>
          </div>
        </div>

        <div v-else-if="view === 'choose'" class="center-state choose">
          <h2>How will you pay?</h2>
          <div class="total-box">
            <div class="total-label">TOTAL TO PAY</div>
            <div class="total-amount">₱{{ orderTotal }}</div>
          </div>
          <button class="pay-choice" type="button" @click="chooseCash">Cash<br><small>Pay at the cart with a pay code</small></button>
          <button class="pay-choice" type="button" @click="chooseGcash">GCash QR<br><small>Pay code, scan, attach screenshot</small></button>
          <p v-if="chooseError" class="choose-error">{{ chooseError }}</p>
          <button class="back choose-back" type="button" @click="view = 'menu'">Back to order</button>
        </div>

        <div v-else-if="view === 'pay'" class="center-state">
          <div class="label">PAY CODE</div>
          <div class="code">{{ ticket?.pay_code }}</div>
          <div class="total-box">
            <div class="total-label">TOTAL TO PAY</div>
            <div class="total-amount">₱{{ ticket?.total_amount }}</div>
          </div>
          <p>Show this code at the cart and pay there.</p>
          <p class="place-line">{{ placeName }} · {{ fulfillment === 'dine_in' ? 'Dine in' : 'Take out' }}</p>
          <button class="back" type="button" @click="backFromCash">Back to order</button>
        </div>

        <div v-else-if="view === 'gcash'" class="center-state">
          <div v-if="ticket?.pay_code" class="label">PAY CODE</div>
          <div v-if="ticket?.pay_code" class="code gcash-code">{{ ticket.pay_code }}</div>
          <div class="label">GCASH QR</div>
          <img v-if="gcashQrUrl" :src="gcashQrUrl" alt="Shop GCash QR" class="gcash-qr-img" />
          <div v-else class="gcash-qr" aria-hidden="true"></div>
          <div class="total-box">
            <div class="total-label">TOTAL TO PAY</div>
            <div class="total-amount">₱{{ ticket?.total_amount || orderTotal }}</div>
          </div>
          <label class="attach" :class="{ attached: proofFile }">
            {{ proofFile ? 'Screenshot attached' : 'Attach screenshot' }}
            <input type="file" accept="image/*" hidden @change="onProof" />
          </label>
          <div v-if="proofFile" class="proof-ok">
            <img v-if="proofPreview" :src="proofPreview" alt="Attached screenshot" class="proof-preview" />
            <div class="proof-name">{{ proofFile.name }}</div>
          </div>
          <div v-if="submitError" class="choose-error">{{ submitError }}</div>
          <div class="gcash-actions">
            <button class="back" type="button" @click="backFromCash">Back</button>
            <button class="primary" type="button" :disabled="!proofFile" @click="submitGcash">Submit</button>
          </div>
        </div>

        <div v-else-if="view === 'pending'" class="center-state">
          <h2>Pending</h2>
          <div v-if="ticket?.pay_code" class="label">PAY CODE</div>
          <div v-if="ticket?.pay_code" class="code gcash-code">{{ ticket.pay_code }}</div>
          <p>Staff are checking your GCash screenshot.</p>
        </div>

        <div v-else-if="view === 'paid'" class="center-state">
          <div class="paid-mark">✓</div>
          <h2>Paid</h2>
          <div class="seq">{{ ticket?.order_number }}</div>
          <p>This is your waiting number.</p>
          <p class="wait-call">Wait for your number to be called.</p>
          <button class="primary new-order" type="button" @click="startNewOrder">New order</button>
        </div>

        <div v-else-if="view === 'cancelled'" class="center-state">
          <h2>Order cancelled</h2>
          <button class="primary" type="button" @click="startNewOrder">New order</button>
        </div>
      </div>

      <div v-if="view === 'menu'" class="phone-footer">
        <div class="fulfill">
          <button type="button" :class="{ on: fulfillment === 'dine_in' }" @click="fulfillment = 'dine_in'">Dine in</button>
          <button type="button" :class="{ on: fulfillment === 'take_out' }" @click="fulfillment = 'take_out'">Take out<br><small>+₱10 per box</small></button>
        </div>
        <div v-if="boxCount > 0" class="box-row">
          <span>Take-out boxes ×{{ boxCount }}</span>
          <span>₱{{ boxCount * 10 }}</span>
        </div>
        <div class="cart-total"><span>Total</span><span>₱{{ orderTotal }}</span></div>
        <button class="primary proceed" type="button" :disabled="cart.length === 0" @click="view = 'choose'">Proceed to payment</button>
      </div>

      <div v-if="menuOpen && !spicyItem" class="menu-modal">
        <div class="menu-sheet">
          <div class="menu-sheet-head">
            <h2>Add to order</h2>
            <button class="menu-close" type="button" aria-label="Close menu" @click="menuOpen = false">×</button>
          </div>
          <div class="menu-tabs">
            <button type="button" :class="{ on: menuTab === 'burgers' }" @click="menuTab = 'burgers'">Burgers</button>
            <button type="button" :class="{ on: menuTab === 'meals' }" @click="menuTab = 'meals'">Meals</button>
            <button type="button" :class="{ on: menuTab === 'drinks' }" @click="menuTab = 'drinks'">Drinks</button>
          </div>
          <div class="menu-sheet-body">
            <div
              v-for="item in tabItems"
              :key="item.id"
              class="pick-item"
              @click="pickItem(item)"
            >
              <div>
                <div class="item-name">{{ item.name }}</div>
                <div v-if="customerNeedsSpicyChoice(item)" class="item-meta">Regular or Spicy</div>
              </div>
              <div class="item-price">₱{{ item.price }}</div>
            </div>
          </div>
        </div>
      </div>

      <div v-if="spicyItem" class="spicy-modal">
        <div class="spicy-sheet">
          <div class="spicy-sheet-head">
            <h2>{{ spicyItem.name }}</h2>
            <button class="menu-close spicy-close" type="button" aria-label="Close spicy choice" @click="closeSpicy">×</button>
          </div>
          <textarea
            v-model="spicyNote"
            class="spicy-note"
            aria-label="Burger note"
            maxlength="80"
            rows="2"
            placeholder="Note, e.g. no ketchup"
          ></textarea>
          <div class="spicy-choices">
            <button type="button" @click="addItem(spicyItem, false)">Regular</button>
            <button type="button" @click="addItem(spicyItem, true)">Spicy</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import type { MenuItem } from '../models/MenuItem'
import type { CustomerTicket, CustomerTicketItem } from '../models/QrOrdering'
import { customerQrService } from '../services/customerQrService'
import {
  customerMenuTab,
  customerMobileViewport,
  customerNeedsSpicyChoice,
  needsTakeOutBox,
  takeOutBoxCount
} from '../modules/qr/qrOrderingUtils'

type View = 'menu' | 'choose' | 'pay' | 'gcash' | 'pending' | 'paid' | 'cancelled' | 'closed' | 'missing'

const route = useRoute()
const slug = computed(() => String(route.params.slug || ''))
const view = ref<View>('menu')
const placeName = ref('')
const menu = ref<MenuItem[]>([])
const cart = ref<CustomerTicketItem[]>([])
const fulfillment = ref<'dine_in' | 'take_out'>('dine_in')
const menuOpen = ref(false)
const menuTab = ref<'burgers' | 'meals' | 'drinks'>('burgers')
const spicyItem = ref<MenuItem | null>(null)
const spicyNote = ref('')
const ticket = ref<CustomerTicket | null>(null)
const gcashQrUrl = ref<string | null>(null)
const proofFile = ref<File | null>(null)
const proofPreview = ref<string | null>(null)
const chooseError = ref('')
const submitError = ref('')
let pollTimer: number | undefined

const tabItems = computed(() => menu.value.filter((item) => customerMenuTab(item) === menuTab.value))
const boxCount = computed(() => takeOutBoxCount(cart.value.map((item) => ({ name: item.name, category: 'Snack' })), fulfillment.value))
const orderTotal = computed(() => cart.value.reduce((sum, item) => sum + item.price * item.quantity, 0) + boxCount.value * 10)

function tokenKey() {
  return `si-qr-token:${slug.value}`
}

function needsSpicy(name: string) {
  return name.toLowerCase().includes('burger')
}

function cleanNote(value: string) {
  return value.trim().slice(0, 80)
}

function closeSpicy() {
  spicyItem.value = null
  spicyNote.value = ''
}

function addItem(item: MenuItem, spicy: boolean) {
  const note = customerNeedsSpicyChoice(item) ? cleanNote(spicyNote.value) : ''
  cart.value.push({
    menu_id: item.id,
    name: item.name,
    quantity: 1,
    price: item.price,
    subtotal: item.price,
    is_spicy: spicy,
    needs_box: needsTakeOutBox(item),
    ...(note ? { note } : {})
  })
  closeSpicy()
  menuOpen.value = false
}

function pickItem(item: MenuItem) {
  if (customerNeedsSpicyChoice(item)) {
    spicyNote.value = ''
    spicyItem.value = item
    return
  }
  addItem(item, false)
}

function removeItem(index: number) {
  cart.value.splice(index, 1)
}

function applyTicket(next: CustomerTicket) {
  ticket.value = next
  if (next.status === 'cancelled') view.value = 'cancelled'
  else if (next.payment_status === 'paid') view.value = 'paid'
  else if (next.payment_status === 'pending_review') view.value = 'pending'
  else if (next.payment_method === 'gcash') view.value = 'gcash'
  else view.value = 'pay'
}

async function chooseCash() {
  chooseError.value = ''
  try {
    const created = await customerQrService.createCashOrder({
      slug: slug.value,
      fulfillment: fulfillment.value,
      items: cart.value,
      total_amount: orderTotal.value,
      payment_method: 'cash'
    })
    globalThis.localStorage?.setItem(tokenKey(), created.token)
    applyTicket(created)
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (/closed/i.test(message)) view.value = 'closed'
    else if (/not available/i.test(message)) view.value = 'missing'
    else {
      view.value = 'choose'
      chooseError.value = 'Could not start payment. Try again.'
    }
  }
}

async function chooseGcash() {
  chooseError.value = ''
  try {
    const created = await customerQrService.createGcashOrder({
      slug: slug.value,
      fulfillment: fulfillment.value,
      items: cart.value,
      total_amount: orderTotal.value,
      payment_method: 'gcash'
    })
    globalThis.localStorage?.setItem(tokenKey(), created.token)
    ticket.value = created
    gcashQrUrl.value = await customerQrService.getGcashQrUrl()
    view.value = 'gcash'
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    if (/closed/i.test(message)) view.value = 'closed'
    else if (/not available/i.test(message)) view.value = 'missing'
    else {
      view.value = 'choose'
      chooseError.value = 'Could not start payment. Try again.'
    }
  }
}

async function backFromCash() {
  if (ticket.value) {
    try {
      await customerQrService.withdraw(ticket.value.token)
    } catch {
      applyTicket(await customerQrService.getTicket(ticket.value.token))
      return
    }
  }
  globalThis.localStorage?.removeItem(tokenKey())
  ticket.value = null
  clearProof()
  submitError.value = ''
  view.value = 'menu'
}

function clearProof() {
  if (proofPreview.value) URL.revokeObjectURL(proofPreview.value)
  proofFile.value = null
  proofPreview.value = null
}

function onProof(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  if (proofPreview.value) URL.revokeObjectURL(proofPreview.value)
  proofFile.value = file
  proofPreview.value = file ? URL.createObjectURL(file) : null
  submitError.value = ''
}

async function submitGcash() {
  if (!ticket.value || !proofFile.value) return
  submitError.value = ''
  try {
    const next = await customerQrService.submitGcashProof(ticket.value.token, proofFile.value)
    applyTicket(next)
    if (next.payment_status !== 'pending_review' && next.payment_status !== 'paid') {
      submitError.value = 'Could not submit the screenshot. Try again.'
    }
  } catch {
    try {
      applyTicket(await customerQrService.getTicket(ticket.value.token))
    } catch {
      // Keep the GCash screen if the ticket cannot be refreshed.
    }
    if (view.value === 'gcash') submitError.value = 'Could not submit the screenshot. Try again.'
  }
}

function startNewOrder() {
  globalThis.localStorage?.removeItem(tokenKey())
  ticket.value = null
  cart.value = []
  fulfillment.value = 'dine_in'
  clearProof()
  view.value = 'menu'
}

async function pollTicket() {
  const token = globalThis.localStorage?.getItem(tokenKey())
  if (!token) return
  try {
    applyTicket(await customerQrService.getTicket(token))
  } catch {
    // Keep the last known screen if a poll fails.
  }
}

const STAFF_VIEWPORT = 'width=device-width, initial-scale=1.0, viewport-fit=cover'
let previousViewport: string | null = null
let createdViewport = false

function viewportMetas() {
  return [...document.querySelectorAll('meta[name="viewport"]')]
}

function lockMobileViewport() {
  const metas = viewportMetas()
  if (metas.length === 0) {
    const meta = document.createElement('meta')
    meta.setAttribute('name', 'viewport')
    document.head.appendChild(meta)
    createdViewport = true
    metas.push(meta)
  } else {
    const current = metas[0]?.getAttribute('content') ?? null
    if (current?.includes('device-width')) previousViewport = current
  }
  const content = customerMobileViewport(window.screen?.width)
  metas.forEach((meta) => meta.setAttribute('content', content))
}

function restoreViewport() {
  const metas = viewportMetas()
  if (createdViewport) {
    metas.forEach((meta) => meta.remove())
    createdViewport = false
    return
  }
  const restored = previousViewport || STAFF_VIEWPORT
  metas.forEach((meta) => meta.setAttribute('content', restored))
}

onMounted(async () => {
  lockMobileViewport()
  const place = await customerQrService.getPlace(slug.value)
  if (!place || !place.is_active) {
    view.value = 'missing'
    return
  }
  placeName.value = place.name
  if (place.store_open === false) {
    view.value = 'closed'
    return
  }
  menu.value = (await customerQrService.getMenu()).filter((item) => item.is_active !== false)
  const token = globalThis.localStorage?.getItem(tokenKey())
  if (token) {
    try {
      applyTicket(await customerQrService.getTicket(token))
    } catch {
      globalThis.localStorage?.removeItem(tokenKey())
    }
  }
  pollTimer = window.setInterval(pollTicket, 3000)
})

onUnmounted(() => {
  clearProof()
  if (pollTimer) window.clearInterval(pollTimer)
  restoreViewport()
})
</script>

<style scoped>
.qr-page { height: 100vh; height: 100dvh; overflow: hidden; background: #ececf0; display: flex; justify-content: center; color: #1d1d1f; }
.qr-page button { color: #1d1d1f; background: #fff; }
.phone { width: 100%; max-width: 430px; height: 100%; background: #fff; display: flex; flex-direction: column; position: relative; overflow: hidden; }
.phone-top { padding: 16px 18px 12px; border-bottom: 1px solid #e5e5e5; display: flex; justify-content: space-between; align-items: center; }
.brand { font-weight: 700; letter-spacing: .04em; font-size: 13px; }
.place { color: #86868b; font-size: 13px; margin-top: 2px; }
.header-plus { width: 36px; height: 36px; padding: 0; border: 0; background: transparent; color: #0e3b2e; font-size: 32px; line-height: 1; display: flex; align-items: center; justify-content: center; }
.menu-sheet-head { display: flex; justify-content: space-between; align-items: center; }
.menu-sheet-head h2 { margin: 0; color: #0e3b2e; }
.menu-close { width: 36px; height: 36px; padding: 0; border: 0; border-radius: 10px; background: #eef5f2; color: #0e3b2e; font-size: 22px; line-height: 1; display: flex; align-items: center; justify-content: center; }
.phone-top, .phone-footer { flex-shrink: 0; }
.phone-body { padding: 16px 18px 20px; flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; }
.phone-footer { padding: 12px 18px calc(18px + env(safe-area-inset-bottom)); border-top: 2px solid #0e3b2e; }
.center-state { min-height: 60vh; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 10px; }
.choose { align-items: stretch; }
.choose-error { margin: 4px 0 0; color: #b42318; font-size: 13px; font-weight: 600; text-align: center; }
.order-item, .pick-item { display: flex; justify-content: space-between; gap: 12px; padding: 14px 0; border-bottom: 1px solid #e5e5e5; }
.item-name { font-weight: 600; }
.item-meta, .place-line { color: #86868b; font-size: 12px; }
.item-note { color: #1f6b4a; font-size: 12px; margin-top: 2px; }
.box-note { color: #1f6b4a; font-size: 12px; font-weight: 600; }
.order-side { display: flex; align-items: center; gap: 8px; }
.remove-item { width: 24px; height: 24px; border: 0; border-radius: 50%; background: #f1f1f3; }
.empty-order { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; color: #86868b; }
.fulfill { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px; }
.fulfill button { border: 1px solid #e5e5e5; background: #fff; border-radius: 10px; padding: 7px 8px; font-weight: 600; }
.fulfill button.on { border-color: #0e3b2e; background: #eef5f2; }
.box-row, .cart-total { display: flex; justify-content: space-between; margin-bottom: 8px; }
.cart-total { font-size: 22px; font-weight: 800; }
.primary, .proceed { background: #0e3b2e; color: #fff; border: 0; border-radius: 10px; padding: 12px 18px; font-weight: 700; }
.qr-page .primary, .qr-page .proceed, .qr-page .menu-tabs button.on { color: #fff; background: #0e3b2e; }
.qr-page .header-plus { background: transparent; color: #0e3b2e; }
.qr-page .menu-close { background: #eef5f2; color: #0e3b2e; }
.qr-page .menu-tabs button, .qr-page .spicy-choices button { border-color: #0e3b2e; color: #0e3b2e; background: #fff; }
.qr-page .menu-tabs button.on { color: #fff; background: #0e3b2e; }
.proceed { display: block; margin: 8px auto 0; }
.pay-choice, .attach { border: 1px solid #e5e5e5; background: #fff; border-radius: 14px; padding: 16px; font-weight: 700; text-align: left; }
.attach.attached { border-color: #0e3b2e; background: #eef5f2; color: #0e3b2e; }
.proof-ok { display: flex; flex-direction: column; align-items: center; gap: 6px; width: 100%; }
.proof-preview { display: block; width: auto; max-width: 120px; max-height: 120px; height: auto; object-fit: contain; border: 1px solid #d7e6df; border-radius: 10px; }
.proof-name { color: #1f6b4a; font-size: 12px; font-weight: 600; word-break: break-all; }
.total-box { box-sizing: border-box; width: 100%; max-width: 100%; background: #fff4cc; border: 2px solid #e0b000; border-radius: 14px; padding: 14px 16px; }
.total-amount { font-size: 36px; font-weight: 800; }
.code { font-size: 72px; font-weight: 800; letter-spacing: .08em; }
.gcash-code { font-size: 36px; }
.seq { font-size: 48px; font-weight: 800; }
.wait-call { font-weight: 600; }
.new-order { margin-top: 28px; }
.back { background: none; border: 0; color: #0e3b2e; font-weight: 600; }
.gcash-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; width: 100%; margin-top: 28px; }
.gcash-actions .primary, .gcash-actions .back { box-sizing: border-box; width: 100%; padding: 12px 18px; border-radius: 10px; font-weight: 700; }
.gcash-actions .primary:disabled { opacity: 0.4; cursor: not-allowed; }
.gcash-actions .back { border: 1px solid #0e3b2e; background: #fff; color: #0e3b2e; }
.qr-page .gcash-actions .back { border: 1px solid #0e3b2e; background: #fff; color: #0e3b2e; }
.choose-back { margin-top: 28px; }
.menu-modal { position: absolute; inset: 0; background: rgba(29,29,31,.28); display: flex; align-items: center; justify-content: center; padding: 16px; }
.menu-sheet { width: 100%; background: #fff; border: 1px solid #0e3b2e; border-radius: 22px; padding: 16px; max-height: 80%; overflow: auto; }
.spicy-modal { position: absolute; inset: 0; background: rgba(29,29,31,.28); display: flex; align-items: center; justify-content: center; padding: 16px; }
.spicy-sheet { width: 280px; max-width: 280px; background: #fff; border: 1px solid #0e3b2e; border-radius: 22px; padding: 16px; max-height: 80%; overflow: auto; }
.spicy-sheet-head { display: flex; justify-content: space-between; align-items: center; }
.spicy-sheet h2 { margin: 0; color: #0e3b2e; text-align: left; }
.spicy-note { display: block; box-sizing: border-box; width: 100%; max-width: 100%; margin-top: 12px; min-height: 56px; border: 1px solid #0e3b2e; border-radius: 12px; padding: 8px 10px; color: #1d1d1f; background: #fff; resize: none; font: inherit; }
.qr-page .spicy-note { color: #1d1d1f; }
.menu-sheet .item-price { color: #0e3b2e; font-weight: 700; }
.menu-sheet .pick-item { border-bottom-color: #d7e6df; }
.menu-tabs, .spicy-choices { display: flex; gap: 8px; }
.spicy-choices { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 14px; }
.menu-tabs button, .spicy-choices button { border: 1px solid #0e3b2e; background: #fff; border-radius: 999px; padding: 8px 12px; }
.spicy-choices button { width: 100%; padding: 10px 12px; font-weight: 600; }
.menu-tabs button.on { background: #0e3b2e; color: #fff; }
.gcash-qr { width: 180px; height: 180px; border: 1px solid #e5e5e5; background: repeating-linear-gradient(90deg, #111 0 8px, #fff 8px 16px); }
.gcash-qr-img { display: block; box-sizing: border-box; width: auto; max-width: 100%; height: auto; max-height: 240px; object-fit: contain; }
.paid-mark { width: 84px; height: 84px; border-radius: 50%; background: #e8f6ee; color: #1f6b4a; display: flex; align-items: center; justify-content: center; font-size: 40px; }
</style>
