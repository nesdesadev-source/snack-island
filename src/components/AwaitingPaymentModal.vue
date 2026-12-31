<template>
  <div class="modal-backdrop" @click.self="$emit('close')">
    <div class="modal">
      <div class="wait-line"><span class="wait-label">Waiting #</span><span class="wait-pending">{{ formatWaitingNumberLabel(order.order_number ?? null) }}</span></div>
      <div class="pay-line">{{ payLabel }}</div>
      <div class="ticket-meta">{{ order.qr_place_name }} · {{ order.order_fulfillment === 'take_out' ? 'Take out' : 'Dine in' }}</div>

      <div v-if="displayItems.length" class="items">
        <div v-for="item in displayItems" :key="item.id" class="cart-line">
          <div>
            <span>{{ itemName(item.menu_id || '') }} ×{{ item.quantity }}</span>
            <div v-if="item.note" class="item-note">{{ item.note }}</div>
          </div>
          <span>₱{{ item.subtotal }}</span>
        </div>
      </div>
      <div v-if="voucherApplied" class="cart-line">
        <span>Voucher burger ×1</span>
        <span>₱0</span>
      </div>

      <div class="field-label">Discount</div>
      <div class="chips">
        <button type="button" class="chip" :class="{ on: !selectedDiscountId }" @click="selectedDiscountId = ''">None</button>
        <button
          v-for="discount in discounts"
          :key="discount.id"
          type="button"
          class="chip"
          :class="{ on: selectedDiscountId === discount.id }"
          @click="selectedDiscountId = discount.id"
        >
          {{ discount.name }}
        </button>
      </div>

      <div class="field-label">Voucher</div>
      <div class="voucher-row">
        <input v-model="voucher" placeholder="ISB-231" />
        <button class="ghost" type="button" @click="addVoucher">Add</button>
      </div>

      <div class="field-label">Payment method</div>
      <div class="chips">
        <button type="button" class="chip" :class="{ on: method === 'cash' }" @click="method = 'cash'">Cash</button>
        <button type="button" class="chip" :class="{ on: method === 'gcash' }" @click="method = 'gcash'">GCash</button>
      </div>

      <div v-if="method === 'gcash' && order.payment_proof_path">
        <div class="field-label">GCash screenshot</div>
        <button class="ghost show-shot" type="button" @click="openScreenshot">Show screenshot</button>
        <div v-if="shotError" class="shot-error">{{ shotError }}</div>
      </div>

      <div class="total-box">
        <div class="total-label">AMOUNT TO COLLECT</div>
        <div class="total-amount">₱{{ amount }}</div>
      </div>

      <div v-if="payError" class="pay-error">{{ payError }}</div>
      <div class="modal-actions">
        <button class="danger" type="button" :disabled="paying" @click="cancel">Cancel</button>
        <button class="primary" type="button" :disabled="paying" @click="paid">Paid</button>
      </div>
    </div>
  </div>

  <div v-if="shotUrl" class="shot-backdrop" @click.self="shotUrl = ''">
    <div class="shot-modal">
      <img :src="shotUrl" alt="GCash screenshot" class="shot-image" />
      <button class="ghost" type="button" @click="shotUrl = ''">Close</button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import type { Order, OrderItem } from '../models'
import type { Discount } from '../models/Discount'
import { qrStaffService } from '../services/qrStaffService'
import { discountService } from '../services/discountService'
import { voucherService } from '../services/voucherService'
import { OrderService } from '../services/orderService'
import { deductInventoryForOrder } from '../modules/orders/inventoryDeduction'
import { formatPayCodeLabel, formatWaitingNumberLabel } from '../modules/qr/qrOrderingUtils'
import { resolveQrProofUrl } from '../modules/qr/qrProofUrl'
import { qrLocalBackend } from '../modules/qr/qrLocalBackend'

const props = withDefaults(defineProps<{
  order: Order
  items?: OrderItem[]
  itemName?: (id: string) => string
}>(), {
  items: () => [],
  itemName: () => 'Item'
})
const emit = defineEmits<{ close: []; paid: []; cancelled: [] }>()

const method = ref<'cash' | 'gcash'>(props.order.payment_method === 'gcash' ? 'gcash' : 'cash')
const discounts = ref<Discount[]>([])
const selectedDiscountId = ref('')
const voucher = ref('')
const voucherApplied = ref(false)
const voucherCode = ref('')
const loadedItems = ref<OrderItem[]>([...props.items])
const shotUrl = ref('')
const shotError = ref('')
const payError = ref('')
const paying = ref(false)

function staffErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  if (error && typeof error === 'object' && 'message' in error) {
    const message = String((error as { message?: unknown }).message || '')
    if (message) return message
  }
  return 'Could not mark this ticket paid.'
}
const displayItems = computed(() => (props.items.length > 0 ? props.items : loadedItems.value))

const payLabel = computed(() =>
  formatPayCodeLabel(props.order.pay_code ?? null)
)

const amount = computed(() => {
  const discount = discounts.value.find((row) => row.id === selectedDiscountId.value)
  let total = props.order.total_amount
  if (discount?.discount_type === 'percentage') total = Math.round(total * (1 - discount.amount / 100))
  if (discount?.discount_type === 'flat') total = Math.max(0, total - discount.amount)
  return total
})

onMounted(async () => {
  if (props.items.length === 0) {
    loadedItems.value = await loadTicketItems()
  }
  try {
    discounts.value = (await discountService.getAll()).filter((discount) => discount.is_active)
  } catch {
    discounts.value = [{ id: 'senior', name: 'Senior 20%', amount: 20, discount_type: 'percentage', is_active: true }]
  }
})

async function openScreenshot() {
  if (!props.order.payment_proof_path) return
  shotError.value = ''
  try {
    shotUrl.value = (await resolveQrProofUrl(props.order.payment_proof_path)) || ''
    if (!shotUrl.value) shotError.value = 'Could not load the screenshot.'
  } catch {
    shotError.value = 'Could not load the screenshot.'
  }
}

async function addVoucher() {
  const code = voucher.value.trim()
  if (!code) return
  try {
    await voucherService.lookupForRedemption(code, [])
  } catch {
    // Overnight mock: still show the voucher line on the staff ticket.
  }
  voucherApplied.value = true
  voucherCode.value = code
}

async function loadTicketItems(): Promise<OrderItem[]> {
  if (props.items.length > 0) return props.items
  try {
    const live = await OrderService.getOrderItemsBulk([props.order.id])
    if (live.length > 0) return live
  } catch {
    // Fall through to the local mock items.
  }
  return qrLocalBackend.isEnabled() ? qrLocalBackend.listTicketItems(props.order.id) : []
}

async function paid() {
  if (paying.value) return
  paying.value = true
  payError.value = ''
  try {
    const items = await loadTicketItems()
    try {
      await qrStaffService.applyUnpaidAdjustments(
        props.order.id,
        amount.value,
        selectedDiscountId.value || null
      )
    } catch {
      // Keep collecting the modal amount even if the unpaid-ticket RPC is missing.
    }
    if (items.length > 0) {
      try {
        const check = await OrderService.checkInventoryForOrderItems(items)
        if (!check.isAvailable) {
          const names = check.insufficientItems.map((item) => item.ingredientName).join(', ')
          if (!confirm(`There are insufficient items: ${names}. Do you want to continue regardless?`)) return
        }
      } catch {
        // Continue when inventory cannot be checked in the local mock.
      }
    }
    if (voucherCode.value) {
      try {
        await voucherService.redeemVouchers([voucherCode.value], props.order.id)
      } catch (error) {
        console.error('Error redeeming voucher for QR ticket:', error)
      }
    }
    await qrStaffService.markPaid(props.order.id, method.value)
    if (items.length > 0) {
      try {
        await deductInventoryForOrder(items)
      } catch (error) {
        console.error('Error deducting inventory for paid QR ticket:', error)
      }
    }
    emit('paid')
  } catch (error) {
    payError.value = staffErrorMessage(error)
  } finally {
    paying.value = false
  }
}

async function cancel() {
  if (!confirm('Cancel this unpaid order?')) return
  await qrStaffService.cancelUnpaid(props.order.id)
  try {
    await voucherService.releaseVouchersForOrder(props.order.id)
  } catch (error) {
    console.error('Error releasing voucher for cancelled QR ticket:', error)
  }
  emit('cancelled')
}
</script>

<style scoped>
.modal-backdrop { position: fixed; inset: 0; background: rgba(255,255,255,.82); display: flex; align-items: center; justify-content: center; padding: 20px; z-index: 1200; color: #1d1d1f; }
.modal { width: 380px; max-width: 100%; max-height: 90vh; overflow: auto; background: #fff; border: 1px solid #e5e5e5; border-radius: 16px; padding: 18px; color: #1d1d1f; }
.modal button { color: #1d1d1f; }
.wait-line { display: flex; gap: 6px; align-items: baseline; }
.wait-label { font-size: 12px; font-weight: 700; color: #515154; }
.wait-pending { font-size: 22px; font-weight: 800; color: #9a6700; }
.pay-line, .ticket-meta { color: #515154; font-size: 13px; margin-top: 4px; }
.items { margin-top: 12px; }
.cart-line { display: flex; justify-content: space-between; gap: 12px; padding: 4px 0; font-size: 13px; }
.item-note { color: #1f6b4a; font-size: 12px; margin-top: 2px; }
.field-label { font-size: 12px; font-weight: 700; color: #515154; margin: 12px 0 6px; }
.chips { display: flex; gap: 6px; flex-wrap: wrap; }
.chip { border: 1px solid #e5e5e5; background: #fff; border-radius: 999px; padding: 4px 8px; }
.chip.on { background: #e8f6ee; border-color: #b7dfc6; }
.voucher-row { display: flex; gap: 8px; }
.voucher-row input { flex: 1; padding: 8px 10px; border: 1px solid #e5e5e5; border-radius: 8px; background: #fff; color: #1d1d1f; }
.show-shot { width: 100%; padding: 10px 12px; font-weight: 700; color: #0e3b2e; border-color: #0e3b2e; }
.shot-error { margin-top: 6px; color: #b42318; font-size: 13px; font-weight: 600; }
.pay-error { margin-top: 12px; color: #b42318; font-size: 13px; font-weight: 600; }
.shot-backdrop { position: fixed; inset: 0; background: rgba(29,29,31,.45); display: flex; align-items: center; justify-content: center; padding: 20px; z-index: 1300; }
.shot-modal { width: min(420px, 100%); max-height: 90vh; overflow: auto; background: #fff; border-radius: 16px; padding: 16px; display: flex; flex-direction: column; gap: 12px; color: #1d1d1f; }
.shot-modal button { color: #1d1d1f; }
.shot-image { display: block; width: auto; max-width: 100%; height: auto; max-height: 70vh; object-fit: contain; margin: 0 auto; }
.total-box { margin-top: 14px; background: #fff4cc; border: 2px solid #e0b000; border-radius: 14px; padding: 14px 16px; }
.total-label { font-size: 11px; font-weight: 700; letter-spacing: 0.04em; color: #7a5b00; }
.total-amount { font-size: 36px; font-weight: 800; }
.modal-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 16px; }
.primary { background: #0e3b2e; color: #fff; border: 0; border-radius: 10px; padding: 10px 14px; font-weight: 600; }
.modal .primary { color: #fff; }
.danger { background: #fff; border: 1px solid #f1c0c0; color: #b42318; border-radius: 10px; padding: 10px 14px; font-weight: 600; }
.ghost { background: #fff; border: 1px solid #e5e5e5; border-radius: 8px; padding: 6px 10px; }
</style>
