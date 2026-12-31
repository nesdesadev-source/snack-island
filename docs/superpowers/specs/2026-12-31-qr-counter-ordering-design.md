# QR counter ordering

Date: 2026-12-31  
Status: Approved  
UI: Approved 2026-12-31 from mockup `qr-ui-screens-v29.html`  
App: Snack Island POS  
Branch: `feat/qr-counter-ordering`

## 1. Intent

Customers scan a place-specific QR, order on their phone, and pay with Cash or GCash QR. Cash and GCash both get a short pay code. GCash also uses a payment screenshot that staff approve. After payment is confirmed, the phone shows the lifetime order number. Staff later call that number when the food is ready. The POS shows which QR place the order came from, so staff can hand it over at the cart or deliver it.

This is the first customer-facing ordering path. Today only staff create orders on the POS.

### What the user said

- Scan QR → select orders → proceed to payment (button or swipe) → unique digit code on the phone → present the code at the cart → staff confirm payment on the POS and mark paid → staff give the waiting number → staff call that number.
- Payment is at the counter for now.
- Each QR is unique to a place (cart, N&F Guesthouse, and others) so the POS can show where the order came from.
- Unpaid QR orders appear on the staff POS so staff can mark them paid.
- Unpaid QR orders wait in **Awaiting payment**. After paid, they enter **TO DO** for cooking.
- Marking paid also records the payment method. QR tickets use **Cash** or **GCash** only.
- While unpaid, the customer phone shows a random 4-digit pay code.
- After paid, the waiting number is the lifetime order count.
- After paid, the customer phone shows the lifetime sequence number and a **New order** button. This applies to both Cash and GCash.
- Staff may still give the sequential number on a hard copy (printed paper or a designed card; that physical format is still open).
- After proceed to payment, the customer chooses **Cash** or **GCash QR**.
- Cash and GCash both get a 4-digit pay code.
- GCash shows the pay code and the GCash QR, lets the customer attach a screenshot, and submit. The phone stays **Pending** until staff check the screenshot and approve it.
- A submitted GCash ticket appears in **Awaiting payment**.
- The customer cannot submit a second GCash screenshot. Staff can change the payment method on the ticket. **Cancel** still cancels the order.
- Walk-up POS orders also take the next lifetime order number.
- Admin can add and name QR places.
- Staff can cancel an unpaid QR order from **Awaiting payment**.
- When the store day is closed, the customer QR page refuses new orders and says the cart is closed.
- Ingredients deduct only after staff mark the QR order paid.
- If the customer goes back from the pay-code screen, the unpaid order is removed from the POS.
- A new swipe after editing creates a new pay code.
- End Day warns if unpaid QR tickets are still waiting, and does not block the close.
- Discounts and vouchers stay off the customer QR page. Staff can update the POS ticket if a voucher or discount needs to be added. The customer app does not show that. The customer comes to the cart with the order as placed; staff apply the discount or voucher on their side.

### Goals

- A customer can order from a place QR without logging in.
- Staff can find the unpaid ticket by the 4-digit pay code, take payment, and send it to the kitchen.
- Staff can see the QR place on the ticket.
- Every placed order, QR or walk-up, gets a lifetime order number used as the waiting number.
- Closed store days cannot take QR orders.
- Staff can add a discount or voucher to an unpaid QR ticket before collecting payment.

### Non-goals

- Card rails, or an automatic GCash API confirmation. GCash is QR plus screenshot, approved by staff.
- Thermal printer integration, or locking the hard-copy design.
- Customer accounts, order history, or loyalty.
- Discounts and vouchers on the customer QR page. The customer app never shows discount or voucher controls.
- A separate customer website.
- Changing ledger, payroll, clock, or inventory recipe rules.
- Changing staff POS variation pickers. Staff will turn off fries and drink choices themselves in menu settings.

### Anti-goals

- Kitchen cooking an unpaid QR ticket.
- Deducting ingredients for an unpaid or withdrawn QR ticket.
- Letting a closed store accept new QR orders.
- Letting a customer resubmit a GCash screenshot after staff have reviewed the first one.

## 2. Approaches considered

1. **Same Snack Island web app (chosen).** Public customer routes, admin QR places, and staff POS changes live in this Vue + Supabase app. One deploy, same menu, same store-day rules.
2. **Separate customer website.** Cleaner public surface, two frontends and duplicated order logic.
3. **Staff re-enter QR orders by hand.** Faster to start, and it drops the live ticket, place tracking, and mark-paid flow.

The user chose approach 1.

## 3. Flow

```
Customer scans place QR
        ↓
Store day open?  no → “Cart is closed”
        ↓ yes
Customer picks items, variations, dine-in or take-out
        ↓
Swipe / proceed to payment
        ↓
Choose Cash or GCash QR
        ↓
Cash: Phone PAY CODE 4821
GCash: show GCash QR → attach screenshot → Submit → Pending
        ↓
POS Awaiting payment
Cash ticket: Waiting # after paid · Pay code 4821 · place · items · total
GCash ticket: Waiting # after paid · Pay code 5930 · screenshot waiting for staff
        ↓
Customer may go back from unpaid cash pay-code → ticket leaves the POS
Staff may cancel unpaid → phone shows cancelled + New order
Staff may change payment method on the ticket
        ↓
Cash: staff mark Paid
GCash: staff approve screenshot
        ↓
Lifetime number assigned (e.g. 12847)
Ingredients deducted
Order moves to TO DO
POS ticket shows Waiting # 12847 and Pay code 4821
Phone shows 12847 + New order
        ↓
READY → staff call 12847
```

Walk-up staff orders skip **Awaiting payment**. They are created paid, take the next lifetime number, deduct ingredients as today, and enter **TO DO**.

## 4. Screens

### Customer (public, no login)

- `/q/:slug` — place QR landing. If the place is missing or inactive, show that this QR is not available. If the store day is closed, show that the cart is closed.
- Menu and cart, phone-first. The customer page stays in a mobile layout even if the phone browser is in desktop mode. Active menu items only, using the live POS menu names and prices. On the customer QR menu, fries are served plain and meal drinks are iced tea, with no fries or drink choice. The only customer choice on a burger is **Regular** or **Spicy**. Staff POS variation screens stay as they are.
- One **+** sits at the top right, beside Snack Island. Tap **+** to open a menu modal. The modal has tabs for **Burgers**, **Meals**, and **Drinks**. Tap a fries, drink, or other non-burger item to add it. Tap a burger or burger meal to choose **Regular** or **Spicy**, then add it. The burger modal has an optional note field above those buttons, for requests such as no ketchup. The cart shows the note. Staff see the same note on the awaiting-payment ticket and on kitchen tickets.
- Current order items sit above **Dine in** / **Take out**. Each item price is on the right, with an **×** beside the price so the customer can remove that item. A burger note shows under the item name. There is no second order list below those buttons.
- If the customer has not selected any order, the menu shows the placeholder **No items yet. Tap + to add from the menu.**
- On the menu, **Total** is on the left and the order total is aligned to the right. **Proceed to payment** is centered below the total.
- The customer menu scrolls on the phone. The Snack Island header stays at the top. **Dine in** / **Take out**, the total, and **Proceed to payment** stay locked at the bottom. The frozen line above **Dine in** is green.
- Customer chooses **Dine in** or **Take out**. Take-out adds a ₱10 box for burger items and fries items, except Solo Fries. The Take out button says **+₱10 per box**. Each boxed current-order line shows **+₱10 box** when take-out is selected, and the total includes those boxes. Drinks, Solo Fries, and other non-burger, non-fries items do not get a box.
- Proceed to payment asks **Cash** or **GCash QR**. **Back to order** sits lower under those choices and returns to the cart. Choosing Cash or GCash creates the unpaid order. This works on a phone that opens the page over the local network.
- Cash: large random 4-digit code, highlighted total, place name. Back withdraws the unpaid order and returns to the cart.
- GCash: GCash QR, attach screenshot, **Submit**. After a screenshot is chosen, the page shows **Screenshot attached** and the file name, and **Submit** turns on. Then **Pending** until staff approve. **Back** is on the left and **Submit** is on the right, a little lower on the screen.
- After staff confirm payment: lifetime sequence number, “Wait for your number to be called.”, and **New order** a little lower on the screen.
- After staff cancel: cancelled message and **New order**.
- **New order** starts a fresh cart for the same place.
- If the phone still holds an unpaid ticket token and the customer reopens the same place QR, refresh, or rescans, the unpaid screen resumes. A second unpaid ticket is not created. Back is what withdraws a cash unpaid ticket.

The unpaid screen must notice paid or cancelled without the customer refreshing. Polling is enough.

The phone keeps a secret order token (not the 4-digit code) so it can read only that ticket.

### Admin

- New sidebar tab **Queuing**, admin only, placed below **Audit**. This page holds the shop GCash QR and QR places.
- Queuing shows one **Shop GCash QR**. Admin can show it, save it, or upload a replacement. Customers who choose GCash QR see this image.
- **QR places** on Queuing: add, rename, and delete a place. Each place has a stable slug and a QR that opens `/q/:slug`.
- Each place is one compact row: name, link, **Show QR**, **Save QR**, and **Delete**. The list does not show a small QR image.
- **Show QR** opens the place QR large enough to scan or check, with **Save QR** and **Close**.
- **Add place** opens a form with the place name. The QR link is generated from that name. Cancel closes the form. Add place saves the new place.
- **Delete** asks for confirmation first. After delete, that QR stops taking new orders. Existing tickets keep the place name they were created with.
- Admin can view and print or save the QR image.
- Seed is not required. Admin can add Cart and N&F Guesthouse.

### Staff POS

- New **Awaiting payment** row above **TO DO**. Existing **TO DO / READY / DONE** stay. Each card labels **Waiting #** and **Pay code**. The waiting number is larger than the pay code. While unpaid, Waiting # reads **after paid**. Cash and GCash cards both show the pay code. Cards also show place name, items, any burger note, total, fulfillment, and time.
- Staff can search or filter **Awaiting payment** by the 4-digit code.
- While the Order page is open, the POS checks **Awaiting payment** every 3 seconds. It does not reload the full order list on every check. If a waiting ticket is paid or cancelled, the POS then refreshes the kitchen rows so the ticket can move to **TO DO**.
- Clicking an awaiting-payment ticket opens a modal. The card itself has no action buttons.
- The modal shows items, discount, voucher, payment method, and amount to collect. Payment method on a QR ticket is **Cash** or **GCash** only. Cash tickets highlight **Cash** and hide the screenshot. GCash tickets highlight **GCash** and show **Show screenshot** when one was submitted. That button opens a modal with the screenshot image. Staff can switch between Cash and GCash. If they switch to Cash, the screenshot hides. If they switch to GCash, **Show screenshot** shows when one was submitted. The only actions are **Paid** and **Cancel**.
- Discount and voucher stay staff-only. Same active discounts as walk-up. A voucher adds the same free burger line as today’s voucher order. The POS total updates. The customer phone keeps the original total.
- **Paid** assigns the lifetime number, deducts ingredients, including voucher items, and moves the order to **TO DO**. For GCash, **Paid** means staff approved the screenshot.
- **Cancel** confirms first. No lifetime number. No inventory change. If a voucher was attached, it is released.
- **TO DO / READY / DONE** cards show **Waiting #** with the lifetime number in large type. QR cash and GCash cards also show **Pay code** in smaller type, so staff can match a customer who still says 4821 to waiting number 12847. Walk-up cards show the waiting number only.
- The awaiting-payment modal uses the same labels. Waiting # is assigned when staff tap **Paid**.

## 5. Rules

- Pay code: random 4 digits, unique among orders that are currently unpaid. Leading zeros allowed (`0042`).
- Lifetime number: integer, starts from the backfill of existing orders, then increments by 1 for each order that becomes paid. Never reused. Shown in full, including past 4 digits.
- QR unpaid create does not assign a lifetime number and does not deduct inventory.
- Mark paid is the moment a QR order gets its lifetime number and inventory deduction.
- Walk-up create assigns the lifetime number and deducts inventory, same timing as today.
- Withdraw (customer back) and staff cancel apply only while unpaid. If staff already marked paid, withdraw fails and the phone moves to the paid screen.
- If two staff try to mark the same unpaid code paid, the first succeeds.
- Unpaid tickets do not enter **TO DO**, **READY**, or sales totals.
- Sales, dashboard, audit, and cash remittance keep the current rule: an order counts when it is **completed**. Mark paid only moves a QR order into **TO DO**.
- Store session: QR create requires an open `store_sessions` row. Start Day / End of Day stay as they are.
- End Day warns if **Awaiting payment** still has unpaid tickets, or if **TO DO** / **READY** still has orders. Staff can still close. This matches today’s open-order warning.
- After End Day, leftover unpaid QR tickets are cancelled. They take no lifetime number and deduct no inventory. The customer phone shows cancelled. A closed day cannot mark those tickets paid. This leftover-cancel is a builder call so unpaid codes do not sit hidden until the next session.
- Customer QR pages have no discount or voucher UI. Staff apply those on the unpaid POS ticket when the customer arrives at the cart.
- Discount or voucher changes happen only while the QR ticket is unpaid. After mark paid, the ticket follows the normal kitchen flow.
- If staff cancel an unpaid ticket that already had a voucher attached, the voucher is released.
- Existing kitchen flow after **TO DO** stays: pending → ready → completed, cancel restores inventory.
- Customer swipe does not show stock levels. If recipes are short at mark paid, staff see the same insufficient-inventory warning as walk-up and can continue. Deduction still happens at mark paid.

## 6. Data

New table `qr_places`:

| Column | Meaning |
|---|---|
| id | uuid |
| name | Admin-facing name, e.g. `Cart`, `N&F Guesthouse` |
| slug | URL slug, unique |
| is_active | Inactive QR cannot start new orders |
| created_at / updated_at | timestamps |

`orders` additions:

| Column | Meaning |
|---|---|
| source | `pos` or `qr` |
| qr_place_id | Place for QR orders; null for walk-up |
| qr_place_name | Snapshot of the place name at create |
| pay_code | 4-digit cash or GCash code; kept after paid so POS can still show it; cleared on cancel or withdraw |
| payment_status | `unpaid`, `pending_review`, or `paid` |
| payment_method | QR tickets: `cash` or `gcash`, changeable by staff while unpaid. Walk-up keeps the existing methods. |
| payment_proof_path | GCash screenshot path; null for cash |
| order_number | Lifetime number; null while unpaid |
| customer_token | Secret for the customer phone to read its ticket |

A counter row or sequence holds the next lifetime number.

Existing orders are backfilled with `source = pos`, `payment_status = paid`, and `order_number` in `created_at` order so the lifetime count includes history.

Public customer access uses dedicated RPCs. The phone must not receive staff order lists, inventory, or other customers’ tickets. Staff RPCs stay authenticated.

Mark paid keeps `pay_code` on the QR cash or GCash order so staff POS tickets can show both the pay code and the waiting number. Withdraw and cancel clear `pay_code` so the 4-digit value can be issued again. Uniqueness is among currently unpaid orders, so a paid ticket may keep 4821 while a later unpaid ticket is issued a new code. The cancelled or withdrawn row can stay as `cancelled` for staff history, or be removed; either is fine if the POS no longer shows it in **Awaiting payment**.

## 7. Calls left to the builder

- Exact public RPC names and polling interval.
- QR image library.
- Whether withdrawn unpaid rows are deleted or stored as cancelled.
- Visual design of the paid screen, as long as the phone shows the lifetime number and **New order**.
- Hard-copy printing. The phone now also shows the lifetime number.
- Where the GCash QR image is stored. Admin uploads it on Queuing.

## 8. Testing focus

- Closed store day blocks QR create.
- Inactive or unknown slug cannot order.
- Swipe creates unpaid ticket with unique 4-digit code; POS **Awaiting payment** shows place and items.
- Back withdraws unpaid ticket; new swipe issues a new code.
- Mark paid requires payment method, assigns lifetime number, deducts inventory, moves to **TO DO**.
- Cancel unpaid does not assign a number or deduct inventory.
- Customer phone switches to paid and shows the lifetime number, or to cancelled.
- Cash choice shows the 4-digit pay code.
- GCash choice shows the 4-digit pay code, the QR, screenshot attach, and Pending after submit.
- Staff GCash modal highlights GCash and shows the screenshot; Paid approves it; payment method can be changed; Cancel cancels.
- Staff cash modal highlights Cash and does not show a screenshot preview.
- If Paid cannot mark the ticket, the modal stays open and shows the error.
- Walk-up order gets the next lifetime number and still deducts inventory at create.
- Paid QR order cancel after **TO DO** still restores inventory.
- Two unpaid tickets cannot share a pay code.
- End Day with unpaid tickets warns and still closes; leftover unpaid tickets cancel.
- Reopening the same place QR while an unpaid token is on the phone resumes that pay code.
- Staff can add a discount or voucher on an unpaid QR ticket; the customer phone total does not change.
- Mark paid uses the staff-adjusted total.
