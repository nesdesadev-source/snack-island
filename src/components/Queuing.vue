<template>
  <div class="queuing-page">
    <div class="page-head">
      <strong>Queuing</strong>
      <button class="primary" type="button" @click="openAdd">Add place</button>
    </div>

    <div class="queuing-label">GCASH QR</div>
    <div class="place-row">
      <div class="place-info">
        <strong>Shop GCash QR</strong>
        <div class="ticket-meta">Shown to customers who pay with GCash QR</div>
      </div>
      <div class="place-actions">
        <button class="ghost" type="button" @click="showGcashQr">Show QR</button>
        <button class="ghost" type="button" @click="saveGcashQr">Save QR</button>
        <button class="ghost" type="button" @click="openChangeGcash">Change QR</button>
      </div>
    </div>

    <div class="queuing-label">PLACES</div>
    <div v-for="place in places" :key="place.id" class="place-row">
      <div class="place-info">
        <strong>{{ place.name }}</strong>
        <div class="ticket-meta">/q/{{ place.slug }} · Active · {{ place.slug === 'cart' ? 'Pickup at the cart' : 'Deliver to this place' }}</div>
      </div>
      <div class="place-actions">
        <button class="ghost" type="button" @click="showQr(place.name, placeUrl(place.slug))">Show QR</button>
        <button class="ghost" type="button" @click="saveQr(place.name, placeUrl(place.slug))">Save QR</button>
        <button class="ghost" type="button" @click="openRename(place)">Rename</button>
        <button class="danger" type="button" @click="removePlace(place)">Delete</button>
      </div>
    </div>

    <div v-if="adding" class="modal-backdrop" @click.self="adding = false">
      <div class="modal">
        <h3>Add place</h3>
        <div class="ticket-meta">Customers scan this place QR to order.</div>
        <div class="field-label">Place name</div>
        <input v-model="placeName" placeholder="N&F Guesthouse" />
        <div class="slug-preview">QR link: /q/{{ slugFromPlaceName(placeName || 'place') }}</div>
        <div class="modal-actions">
          <button class="ghost" type="button" @click="adding = false">Cancel</button>
          <button class="primary" type="button" @click="savePlace">Add place</button>
        </div>
      </div>
    </div>

    <div v-if="renaming" class="modal-backdrop" @click.self="renaming = null">
      <div class="modal">
        <h3>Rename place</h3>
        <div class="field-label">Place name</div>
        <input v-model="placeName" aria-label="Place name" />
        <div class="slug-preview">QR link: /q/{{ renaming.slug }}</div>
        <div class="modal-actions">
          <button class="ghost" type="button" @click="renaming = null">Cancel</button>
          <button class="primary" type="button" @click="saveRename">Save</button>
        </div>
      </div>
    </div>

    <div v-if="qrPreview" class="modal-backdrop" @click.self="qrPreview = null">
      <div class="modal" style="text-align:center;">
        <h3>{{ qrPreview.title }}</h3>
        <div class="ticket-meta">{{ qrPreview.link }}</div>
        <img v-if="qrPreview.image" :src="qrPreview.image" alt="QR code" class="qr-lg" />
        <div class="modal-actions">
          <button class="ghost" type="button" @click="qrPreview = null">Close</button>
          <button class="primary" type="button" @click="saveQr(qrPreview.title, qrPreview.link)">Save QR</button>
        </div>
      </div>
    </div>

    <div v-if="changingGcash" class="modal-backdrop" @click.self="changingGcash = false">
      <div class="modal">
        <h3>Change GCash QR</h3>
        <div class="ticket-meta">Upload the shop GCash QR that customers will scan.</div>
        <input type="file" accept="image/*" @change="onGcashFile" />
        <div v-if="gcashError" class="gcash-error">{{ gcashError }}</div>
        <div class="modal-actions">
          <button class="ghost" type="button" @click="changingGcash = false">Cancel</button>
          <button class="primary" type="button" @click="saveGcash">Save</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import QRCode from 'qrcode'
import type { QrPlace } from '../models/QrOrdering'
import { qrPlaceService } from '../services/qrPlaceService'
import { slugFromPlaceName } from '../modules/qr/qrOrderingUtils'

const places = ref<QrPlace[]>([])
const gcashUrl = ref<string | null>(null)
const adding = ref(false)
const renaming = ref<QrPlace | null>(null)
const changingGcash = ref(false)
const placeName = ref('')
const pendingGcash = ref<File | null>(null)
const gcashError = ref('')
const qrPreview = ref<{ title: string; link: string; image: string } | null>(null)

function placeUrl(slug: string) {
  return `${window.location.origin}/q/${slug}`
}

async function load() {
  places.value = await qrPlaceService.listPlaces()
  gcashUrl.value = await qrPlaceService.getGcashQrUrl()
}

function openAdd() {
  placeName.value = ''
  adding.value = true
}

async function savePlace() {
  if (!placeName.value.trim()) return
  const created = await qrPlaceService.addPlace(placeName.value.trim())
  adding.value = false
  places.value = [...places.value.filter((place) => place.id !== created.id), created]
}

function openRename(place: QrPlace) {
  renaming.value = place
  placeName.value = place.name
}

async function saveRename() {
  if (!renaming.value || !placeName.value.trim()) return
  const updated = await qrPlaceService.renamePlace(renaming.value.id, placeName.value.trim())
  renaming.value = null
  places.value = places.value.map((place) => place.id === updated.id ? updated : place)
}

async function removePlace(place: QrPlace) {
  if (!confirm(`Delete ${place.name}? This QR will stop taking new orders.`)) return
  await qrPlaceService.deletePlace(place.id)
  await load()
}

async function qrImage(value: string) {
  if (!value) return ''
  return QRCode.toDataURL(value)
}

async function showQr(title: string, link: string) {
  qrPreview.value = { title, link, image: await qrImage(link) }
}

function showGcashQr() {
  if (!gcashUrl.value) return
  qrPreview.value = { title: 'GCash QR', link: 'Shop GCash QR', image: gcashUrl.value }
}

function saveGcashQr() {
  if (!gcashUrl.value) return
  const anchor = document.createElement('a')
  anchor.href = gcashUrl.value
  anchor.download = 'gcash-qr.png'
  anchor.click()
}

async function saveQr(title: string, link: string) {
  const image = await qrImage(link)
  if (!image) return
  const anchor = document.createElement('a')
  anchor.href = image
  anchor.download = `${title.replace(/\s+/g, '-').toLowerCase()}-qr.png`
  anchor.click()
}

function openChangeGcash() {
  pendingGcash.value = null
  gcashError.value = ''
  changingGcash.value = true
}

function onGcashFile(event: Event) {
  const input = event.target as HTMLInputElement
  pendingGcash.value = input.files?.[0] ?? null
  gcashError.value = ''
}

async function saveGcash() {
  if (!pendingGcash.value) {
    gcashError.value = 'Choose a QR image first.'
    return
  }
  try {
    gcashUrl.value = await qrPlaceService.saveGcashQr(pendingGcash.value)
    changingGcash.value = false
    pendingGcash.value = null
    gcashError.value = ''
  } catch (error) {
    gcashError.value = error instanceof Error ? error.message : 'Could not save the GCash QR.'
  }
}

onMounted(load)
</script>

<style scoped>
.queuing-page { padding: 20px; color: #1d1d1f; }
.queuing-page button { color: #1d1d1f; }
.queuing-page .primary { color: #fff; }
.page-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; }
.queuing-label { font-size: 12px; font-weight: 700; color: #515154; margin: 16px 0 8px; }
.place-row { display: flex; justify-content: space-between; gap: 12px; align-items: center; padding: 12px 0; border-bottom: 1px solid #eee; }
.ticket-meta { color: #515154; font-size: 13px; margin-top: 4px; }
.place-actions { display: flex; gap: 6px; flex-wrap: wrap; }
.primary { background: #0e3b2e; color: #fff; border: 0; border-radius: 10px; padding: 8px 12px; font-weight: 600; }
.ghost { background: #fff; border: 1px solid #e5e5e5; border-radius: 8px; padding: 6px 10px; }
.danger { background: #fff; border: 1px solid #f1c0c0; color: #b42318; border-radius: 8px; padding: 6px 10px; }
.modal-backdrop { position: fixed; inset: 0; background: rgba(255,255,255,.82); display: flex; align-items: center; justify-content: center; padding: 20px; z-index: 1200; }
.modal { width: 380px; max-width: 100%; background: #fff; border: 1px solid #e5e5e5; border-radius: 16px; padding: 18px; }
.field-label { font-size: 12px; font-weight: 700; margin: 12px 0 6px; }
.modal input { width: 100%; padding: 8px 10px; border: 1px solid #e5e5e5; border-radius: 8px; background: #fff; color: #1d1d1f; }
.slug-preview { margin-top: 8px; color: #1f6b4a; font-weight: 600; }
.gcash-error { margin-top: 10px; color: #b42318; font-size: 13px; }
.modal-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 16px; }
.qr-lg { width: 220px; height: 220px; margin: 16px auto; display: block; }
</style>
