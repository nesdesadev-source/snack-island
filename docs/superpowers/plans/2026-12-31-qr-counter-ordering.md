# QR Counter Ordering Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let customers scan a place QR, order on their phone, pay Cash or GCash QR, and let staff mark those tickets paid so they enter the existing kitchen queue with a lifetime waiting number.

**Architecture:** Same Vue app. Public `/q/:slug` routes hide the staff sidebar. Pure helpers own pay codes, take-out boxes, and customer menu tabs. Public RPCs create and read one customer ticket. Staff RPCs stay authenticated. Frontend tests mock Supabase. SQL lives in `migrations/`; applying it waits until someone with Supabase access can run it.

**Tech Stack:** Vue 3, Vue Router, Supabase JS, Vitest (`npx vitest run <file>`), `qrcode` for QR images.

**Spec:** `docs/superpowers/specs/2026-12-31-qr-counter-ordering-design.md`

**Approved UI:** `.superpowers/brainstorm/8412-1798650525/content/qr-ui-screens-v29.html`

## Global Constraints

- Same Snack Island web app. Public customer routes, no login.
- Customer pays **Cash** or **GCash QR** only. QR ticket modal payment methods are Cash and GCash only. Walk-up POS keeps Maya, GoTyMe, BPI, and Other.
- Cash unpaid tickets use a random 4-digit pay code, unique among currently unpaid orders. Leading zeros allowed (`0042`).
- Lifetime waiting number is assigned at mark paid for QR, and at create for walk-up. Shown in full, including past 4 digits.
- Unpaid QR tickets sit in **Awaiting payment**. Kitchen starts only after paid. Ingredients deduct only after paid.
- Customer QR menu: fries plain, meal drinks iced tea, burger choice Regular or Spicy only. Staff POS variation pickers stay as they are.
- Take-out: ₱10 per box for burger items and fries items, except Solo Fries. Solo Fries with Drinks gets no box.
- Discounts and vouchers stay off the customer page. Staff apply them on the unpaid POS ticket.
- Closed store day refuses new QR orders with **Cart is closed**.
- End Day warns if unpaid tickets remain and does not block. Leftover unpaid tickets cancel.
- Tests before production code. Do not commit unless the user asks.
- Do not apply migrations in this environment unless Supabase is reachable. Write the SQL files and mock RPCs in tests.

## File structure

| File | Responsibility |
|---|---|
| `src/models/QrOrdering.ts` | QR place, payment status, customer ticket types |
| `src/models/Order.ts` | Add `source`, place, pay code, payment status, proof path, `order_number` |
| `src/modules/qr/qrOrderingUtils.ts` | Pay code, slug, boxes, customer tabs, ticket labels |
| `migrations/migration_add_qr_counter_ordering.sql` | Tables, columns, backfill, public and staff RPCs |
| `src/services/qrPlaceService.ts` | Admin place CRUD and GCash QR upload |
| `src/services/customerQrService.ts` | Public place, menu, create, poll, withdraw, GCash submit |
| `src/services/qrStaffService.ts` | Awaiting list, mark paid, cancel, discount/voucher on unpaid ticket |
| `src/components/CustomerQrPage.vue` | Public phone flow |
| `src/components/AwaitingPaymentModal.vue` | Unpaid ticket modal |
| `src/components/Queuing.vue` | Admin GCash QR and places |
| `src/components/OrderQueue.vue` | Awaiting payment row and waiting-number labels |
| `src/components/OrderPage.vue` | End Day unpaid warning and leftover cancel |
| `src/router/index.ts` | `/q/:slug` public, `/queuing` admin |
| `src/components/Sidebar.vue` | Queuing below Audit |
| `src/App.vue` | Hide sidebar on `/q/` |
| `Plan.md` | Move QR ordering out of future add-ons |

## Review Focus

1. **Closed day and dead QR.** `/q/cart` with no open session shows **Cart is closed**. Unknown or deleted slug shows the QR is not available. Task 4.
2. **Pay code reuse and leading zeros.** Unpaid codes stay unique, including `0042`. After paid, `4821` may be issued again. Task 1 and Task 2.
3. **Customer back withdraws the unpaid ticket.** POS Awaiting payment loses that card. A new proceed-to-payment issues a new code. Task 4.
4. **Unpaid never cooks or deducts.** Awaiting tickets stay out of TO DO, READY, sales, and inventory until Paid. Task 5.
5. **Cash modal has no screenshot; GCash modal highlights GCash.** Switching to Cash hides the screenshot. Task 5.

---

### Task 1: QR types and pure helpers

**Files:**
- Create: `src/models/QrOrdering.ts`
- Create: `src/modules/qr/qrOrderingUtils.ts`
- Create: `tests/utils/qrOrderingUtils.spec.ts`
- Modify: `src/models/Order.ts`
- Modify: `src/models/index.ts`

**Interfaces:**
- Consumes: `MenuItem` from `src/models/MenuItem.ts`
- Produces:

```ts
export type OrderSource = 'pos' | 'qr'
export type QrPaymentStatus = 'unpaid' | 'pending_review' | 'paid'
export type QrPayMethod = 'cash' | 'gcash'
export type CustomerMenuTab = 'burgers' | 'meals' | 'drinks'

export interface QrPlace {
  id: string
  name: string
  slug: string
  is_active: boolean
}

export function slugFromPlaceName(name: string): string
export function generatePayCode(existingUnpaidCodes: string[]): string
export function needsTakeOutBox(item: Pick<MenuItem, 'name' | 'category'>): boolean
export function takeOutBoxCount(items: Array<Pick<MenuItem, 'name' | 'category'>>, fulfillment: 'dine_in' | 'take_out'): number
export function customerMenuTab(item: Pick<MenuItem, 'name' | 'category'>): CustomerMenuTab
export function customerNeedsSpicyChoice(item: Pick<MenuItem, 'name' | 'has_spicy'>): boolean
export function formatPayCodeLabel(payCode: string | null): string
export function formatWaitingNumberLabel(orderNumber: number | null): string
```

`needsTakeOutBox`: true for burger names and fries names, false for `Solo Fries`, `Solo Fries with Drinks`, drinks, and other non-burger non-fries items.

`customerMenuTab`: Drink → `drinks`. Name includes `Meal` or category `Combo` → `meals`. Fries and other sides → `meals`. Burger names that are not meals → `burgers`.

`formatWaitingNumberLabel(null)` returns `after paid`. `formatWaitingNumberLabel(12847)` returns `12847`.

`formatPayCodeLabel('4821')` returns `Pay code 4821`. `formatPayCodeLabel(null)` returns `no pay code`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest'
import {
  slugFromPlaceName,
  generatePayCode,
  needsTakeOutBox,
  takeOutBoxCount,
  customerMenuTab,
  formatPayCodeLabel,
  formatWaitingNumberLabel
} from '../../src/modules/qr/qrOrderingUtils'

describe('qrOrderingUtils', () => {
  it('slugs N&F Guesthouse to nf-guesthouse', () => {
    expect(slugFromPlaceName('N&F Guesthouse')).toBe('nf-guesthouse')
  })

  it('issues a 4-digit code, including leading zeros, unused by current unpaid codes', () => {
    const code = generatePayCode(['0042', '4821'])
    expect(code).toMatch(/^\d{4}$/)
    expect(['0042', '4821']).not.toContain(code)
  })

  it('boxes burgers and fries except Solo Fries', () => {
    expect(needsTakeOutBox({ name: 'Island Burger', category: 'Snack' })).toBe(true)
    expect(needsTakeOutBox({ name: 'Group Fries', category: 'Side' })).toBe(true)
    expect(needsTakeOutBox({ name: 'Solo Fries', category: 'Side' })).toBe(false)
    expect(needsTakeOutBox({ name: 'Solo Fries with Drinks', category: 'Combo' })).toBe(false)
    expect(needsTakeOutBox({ name: 'Iced Tea', category: 'Drink' })).toBe(false)
    expect(takeOutBoxCount(
      [
        { name: 'Group Fries', category: 'Side' },
        { name: 'Solo Fries', category: 'Side' },
        { name: 'Island Burger', category: 'Snack' }
      ],
      'take_out'
    )).toBe(2)
  })

  it('maps customer tabs and ticket labels', () => {
    expect(customerMenuTab({ name: 'Island Burger', category: 'Snack' })).toBe('burgers')
    expect(customerMenuTab({ name: 'Burger Meal', category: 'Combo' })).toBe('meals')
    expect(customerMenuTab({ name: 'Iced Tea', category: 'Drink' })).toBe('drinks')
    expect(formatWaitingNumberLabel(null)).toBe('after paid')
    expect(formatWaitingNumberLabel(12847)).toBe('12847')
    expect(formatPayCodeLabel('4821')).toBe('Pay code 4821')
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/utils/qrOrderingUtils.spec.ts`
Expected: FAIL with module not found

- [ ] **Step 3: Implement the types and helpers**

Add the Order fields as optional so existing walk-up code still typechecks:

```ts
source?: 'pos' | 'qr' | null
qr_place_id?: string | null
qr_place_name?: string | null
pay_code?: string | null
payment_status?: 'unpaid' | 'pending_review' | 'paid' | null
payment_proof_path?: string | null
order_number?: number | null
customer_token?: string | null
```

`generatePayCode` draws `0000`–`9999` until the value is unused. Throw if all 10000 codes are unpaid.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/utils/qrOrderingUtils.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

Skip unless the user asks to commit.

---

### Task 2: SQL migration file

**Files:**
- Create: `migrations/migration_add_qr_counter_ordering.sql`
- Create: `tests/utils/qrOrderingMigration.spec.ts`

**Interfaces:**
- Consumes: column names from Task 1
- Produces: SQL that adds `qr_places`, `shop_settings` or equivalent GCash QR path, order columns, `order_number_seq`, and RPCs:
  - `get_qr_place(p_slug text)`
  - `get_qr_menu()`
  - `get_shop_gcash_qr()`
  - `create_qr_order(...)`
  - `get_qr_ticket(p_token text)`
  - `withdraw_qr_order(p_token text)`
  - `submit_qr_gcash(p_token text, p_proof_path text)`
  - `list_awaiting_payment_orders()`
  - `mark_qr_order_paid(p_id uuid, p_payment_method text)`
  - `cancel_unpaid_qr_order(p_id uuid)`
  - `cancel_unpaid_qr_orders_for_closed_day()`

Public RPCs grant execute to `anon`. Staff RPCs require authenticated staff/admin. `create_qr_order` fails when no open `store_sessions` row, when the place is inactive, or when the day is closed. Unpaid create leaves `order_number` null and does not deduct inventory. `mark_qr_order_paid` assigns the next lifetime number, sets `payment_status = paid`, keeps cash `pay_code`, and is the inventory-deduction point on the client.

Backfill existing orders: `source = 'pos'`, `payment_status = 'paid'`, `order_number` in `created_at` order.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const sql = readFileSync(resolve(process.cwd(), 'migrations/migration_add_qr_counter_ordering.sql'), 'utf8')

describe('qr counter ordering migration', () => {
  it('adds qr_places and order ticket columns', () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS qr_places/i)
    expect(sql).toMatch(/pay_code/)
    expect(sql).toMatch(/order_number/)
    expect(sql).toMatch(/customer_token/)
    expect(sql).toMatch(/payment_status/)
  })

  it('defines public ticket RPCs and staff mark-paid', () => {
    expect(sql).toMatch(/CREATE.*FUNCTION get_qr_place/i)
    expect(sql).toMatch(/CREATE.*FUNCTION create_qr_order/i)
    expect(sql).toMatch(/CREATE.*FUNCTION get_qr_ticket/i)
    expect(sql).toMatch(/CREATE.*FUNCTION mark_qr_order_paid/i)
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION get_qr_place/i)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/utils/qrOrderingMigration.spec.ts`
Expected: FAIL with ENOENT

- [ ] **Step 3: Write `migrations/migration_add_qr_counter_ordering.sql`**

Keep existing walk-up `create_order` working. Add new RPCs rather than changing walk-up create semantics, except walk-up create must also assign `order_number`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/utils/qrOrderingMigration.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

Skip unless the user asks to commit. Do not apply the SQL until Supabase is available.

---

### Task 3: QR services

**Files:**
- Create: `src/services/qrPlaceService.ts`
- Create: `src/services/customerQrService.ts`
- Create: `src/services/qrStaffService.ts`
- Create: `tests/services/customerQrService.spec.ts`
- Create: `tests/services/qrStaffService.spec.ts`
- Create: `tests/services/qrPlaceService.spec.ts`

**Interfaces:**
- Consumes: Task 1 types; RPC names from Task 2
- Produces:

```ts
qrPlaceService.listPlaces(): Promise<QrPlace[]>
qrPlaceService.addPlace(name: string): Promise<QrPlace>
qrPlaceService.renamePlace(id: string, name: string): Promise<QrPlace>
qrPlaceService.deletePlace(id: string): Promise<void>
qrPlaceService.getGcashQrUrl(): Promise<string | null>
qrPlaceService.saveGcashQr(file: File): Promise<string>

customerQrService.getPlace(slug: string): Promise<QrPlace | null>
customerQrService.getMenu(): Promise<MenuItem[]>
customerQrService.createCashOrder(input: CreateQrOrderInput): Promise<CustomerTicket>
customerQrService.createGcashOrder(input: CreateQrOrderInput): Promise<CustomerTicket>
customerQrService.getTicket(token: string): Promise<CustomerTicket>
customerQrService.withdraw(token: string): Promise<void>
customerQrService.submitGcashProof(token: string, file: File): Promise<CustomerTicket>

qrStaffService.listAwaiting(): Promise<Order[]>
qrStaffService.markPaid(id: string, method: 'cash' | 'gcash'): Promise<Order>
qrStaffService.cancelUnpaid(id: string): Promise<void>
```

`CreateQrOrderInput` includes `slug`, items, fulfillment, and take-out box count.

- [ ] **Step 1: Write the failing tests**

Mock `src/supabase`. Assert `customerQrService.createCashOrder` calls `create_qr_order` with `p_payment_method: 'cash'` and returns `pay_code`. Assert `qrStaffService.markPaid` calls `mark_qr_order_paid`. Assert `qrPlaceService.addPlace('N&F Guesthouse')` sends slug `nf-guesthouse`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/services/customerQrService.spec.ts tests/services/qrStaffService.spec.ts tests/services/qrPlaceService.spec.ts`
Expected: FAIL with module not found

- [ ] **Step 3: Implement the three services as thin RPC wrappers**

GCash proof upload uses storage bucket `qr-payment-proofs`. Shop GCash QR uses bucket `shop-gcash-qr`. Those bucket names are a builder call.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/services/customerQrService.spec.ts tests/services/qrStaffService.spec.ts tests/services/qrPlaceService.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

Skip unless the user asks to commit.

---

### Task 4: Public customer QR page

**Files:**
- Create: `src/components/CustomerQrPage.vue`
- Create: `tests/components/CustomerQrPage.spec.ts`
- Modify: `src/router/index.ts`
- Modify: `src/App.vue`
- Modify: `tests/router/access.spec.ts`

**Interfaces:**
- Consumes: `customerQrService`, Task 1 helpers
- Produces: public route `/q/:slug` with `meta: { requiresAuth: false }`

Copy and layout follow the approved mockup:
- Header **SNACK ISLAND**, place name, one **+**
- Empty copy: **No items yet. Tap + to add from the menu.**
- Add modal tabs Burgers / Meals / Drinks
- Current order above Dine in / Take out, price on the right, **×** to remove
- Take out button **+₱10 per box**
- Footer locked; green line above Dine in
- **Proceed to payment** → Cash or GCash QR
- Cash screen: **PAY CODE**, highlighted total, Back withdraws
- GCash: QR, attach screenshot, Submit, then **Pending**
- Paid: lifetime number, **Wait for your number to be called.**, **New order**
- Closed: **Cart is closed**

Poll `getTicket` every 3 seconds while unpaid or pending. Store `customer_token` in `localStorage` key `si-qr-token:${slug}`.

- [ ] **Step 1: Write the failing test**

Mount `CustomerQrPage` with mocked `customerQrService`. Cases:
- closed session renders `Cart is closed`
- unknown or inactive slug renders that this QR is not available
- empty cart renders `No items yet`
- take-out Group Fries + Solo Fries + Island Burger adds 2 boxes
- cash proceed shows a 4-digit pay code
- Back calls `withdraw`
- reopening `/q/cart` with `si-qr-token:cart` resumes the unpaid ticket and does not create a second one
- `/q/cart` is reachable while logged out
- `/q/cart` hides the sidebar (`App.vue` treats `/q/` like an auth-less public layout)

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/components/CustomerQrPage.spec.ts tests/router/access.spec.ts`
Expected: FAIL

- [ ] **Step 3: Implement the page, route, and public layout**

Keep customer discount/voucher controls off this page. Default fries to `plain` and meal drinks to `iced_tea` when creating items.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/components/CustomerQrPage.spec.ts tests/router/access.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

Skip unless the user asks to commit.

---

### Task 5: Staff Awaiting payment row and ticket modal

**Files:**
- Create: `src/components/AwaitingPaymentModal.vue`
- Create: `tests/components/AwaitingPaymentModal.spec.ts`
- Create: `tests/components/OrderQueue.awaiting.spec.ts`
- Modify: `src/components/OrderQueue.vue`
- Modify: `src/services/orderService.ts` only if awaiting orders must be excluded from `getOrdersByStatus('pending')`

**Interfaces:**
- Consumes: `qrStaffService`, Task 1 label helpers
- Produces: Awaiting payment row above TO DO. Unpaid QR orders are excluded from TO DO.

Card copy:
- Waiting # larger than Pay code
- Unpaid waiting label: `after paid`
- Cash: `Pay code 4821`
- GCash: `no pay code`
- Search placeholder `Find pay code`

Modal:
- Same labels
- Discount and voucher
- Payment method chips: Cash, GCash only
- Cash ticket highlights Cash and hides screenshot
- GCash ticket highlights GCash and shows screenshot
- Actions: **Paid** and **Cancel** only
- Paid calls `markPaid`, then inventory check/deduct using the existing insufficient-inventory warning path, then refresh queue

- [ ] **Step 1: Write the failing tests**

`OrderQueue.awaiting.spec.ts`: unpaid QR cash order appears under AWAITING PAYMENT, not TO DO. Search `4821` keeps that card.

`AwaitingPaymentModal.spec.ts`: cash ticket shows Cash selected and no `Screenshot preview`. GCash ticket shows GCash selected and `Screenshot preview`. Payment chips are only Cash and GCash. Paid emits after `markPaid`. A paid-but-not-completed QR order does not increase completed sales.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/components/OrderQueue.awaiting.spec.ts tests/components/AwaitingPaymentModal.spec.ts`
Expected: FAIL

- [ ] **Step 3: Implement the row and modal**

Reuse existing discount list and voucher add behavior from walk-up where possible. Customer phone total stays unchanged when staff add a discount.

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/components/OrderQueue.awaiting.spec.ts tests/components/AwaitingPaymentModal.spec.ts tests/components/OrderQueue.fulfillment.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

Skip unless the user asks to commit.

---

### Task 6: Lifetime waiting numbers on kitchen tickets

**Files:**
- Modify: `src/components/OrderQueue.vue`
- Modify: `src/components/OrderForm.vue`
- Modify: `src/services/orderService.ts`
- Create: `tests/components/OrderQueue.waitingNumber.spec.ts`
- Modify: `tests/services/orderService.spec.ts`

**Interfaces:**
- Consumes: `order_number` and `pay_code` on `Order`
- Produces: TO DO / READY / DONE cards show **Waiting #** with `order_number`. QR cash cards also show **Pay code**. Walk-up cards show waiting number only. Walk-up create assigns the next lifetime number.

Replace visible `#{{ order.id.slice(-6) }}` on queue cards with the waiting-number label. Keep the uuid internally.

- [ ] **Step 1: Write the failing test**

Paid QR cash order `{ order_number: 12847, pay_code: '7712', source: 'qr' }` renders `Waiting #` `12847` and `Pay code 7712`. Walk-up `{ order_number: 12846, source: 'pos' }` renders `12846` and no pay code.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/components/OrderQueue.waitingNumber.spec.ts`
Expected: FAIL

- [ ] **Step 3: Update queue cards and walk-up create so new POS orders receive `order_number`**

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/components/OrderQueue.waitingNumber.spec.ts tests/services/orderService.spec.ts tests/components/OrderQueue.fulfillment.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

Skip unless the user asks to commit.

---

### Task 7: Admin Queuing page

**Files:**
- Create: `src/components/Queuing.vue`
- Create: `tests/components/Queuing.spec.ts`
- Modify: `src/router/index.ts`
- Modify: `src/components/Sidebar.vue`
- Modify: `tests/components/Sidebar.spec.ts`
- Modify: `tests/router/access.spec.ts`

**Interfaces:**
- Consumes: `qrPlaceService`
- Produces: `/queuing` admin only. Sidebar **Queuing** below **Audit**.

Page:
- Shop GCash QR row: Show QR, Save QR, Change QR
- Places: name, `/q/:slug`, Show QR, Save QR, Delete
- No small QR thumbnail in the list
- Add place form generates the link from the name
- Rename updates the place name and keeps the existing slug
- Delete asks confirmation

Add `qrcode` and render QR values as `${window.location.origin}/q/${slug}`.

- [ ] **Step 1: Write the failing tests**

Admin sees Queuing. Staff and auditor do not open `/queuing`. Add place `N&F Guesthouse` shows `/q/nf-guesthouse`. Rename keeps slug `nf-guesthouse`. Delete asks for confirmation.

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run tests/components/Queuing.spec.ts tests/components/Sidebar.spec.ts tests/router/access.spec.ts`
Expected: FAIL

- [ ] **Step 3: Implement Queuing, route, and sidebar link**

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run tests/components/Queuing.spec.ts tests/components/Sidebar.spec.ts tests/router/access.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

Skip unless the user asks to commit.

---

### Task 8: End Day unpaid tickets

**Files:**
- Modify: `src/components/OrderPage.vue`
- Modify: `src/services/qrStaffService.ts`
- Create: `tests/components/OrderPage.endDayQr.spec.ts`

**Interfaces:**
- Consumes: awaiting list and `cancel_unpaid_qr_orders_for_closed_day`
- Produces: End Day confirm text mentions unpaid QR tickets when any exist. Close still proceeds if staff confirm. After close, leftover unpaid tickets cancel.

- [ ] **Step 1: Write the failing test**

When awaiting list is non-empty, End Day confirm includes unpaid QR tickets. Confirming close calls leftover cancel. Closed day cannot mark those tickets paid.

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/components/OrderPage.endDayQr.spec.ts`
Expected: FAIL

- [ ] **Step 3: Extend `handleEndDay` in `OrderPage.vue`**

Keep the existing open TO DO / READY warning. Add unpaid awaiting tickets to that warning. Do not block close.

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/components/OrderPage.endDayQr.spec.ts`
Expected: PASS

- [ ] **Step 5: Commit**

Skip unless the user asks to commit.

---

### Task 9: Plan.md and full test pass

**Files:**
- Modify: `Plan.md`

**Interfaces:**
- Consumes: completed Tasks 1–8
- Produces: Plan.md lists QR counter ordering as a current feature, not a future add-on

- [ ] **Step 1: Update Plan.md**

Move **QR Code Ordering** out of Future Add-ons. Add a short Orders note: customers can scan a place QR, pay Cash or GCash, and staff mark the ticket paid before kitchen starts.

- [ ] **Step 2: Run the full suite**

Run: `npx vitest run`
Expected: PASS

- [ ] **Step 3: Browser check after a dev server is available**

Open `/q/cart` logged out, staff `/order`, admin `/queuing`. Confirm customer menu, cash pay code, GCash pending, awaiting modal, and Queuing match the approved mockup. If Supabase is still unavailable, verify the UI against mocked services and say which live RPCs were not exercised.

- [ ] **Step 4: Commit**

Skip unless the user asks to commit.

---

## After the plan

Applying `migrations/migration_add_qr_counter_ordering.sql` and creating storage buckets needs Supabase access. Frontend tasks can land first with mocked RPCs. Live QR create, pay-code uniqueness, and mark-paid inventory deduction stay unverified until that SQL is applied.
