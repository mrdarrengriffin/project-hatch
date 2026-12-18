# Hatch design: domain model, admin and server structure

**Status: agreed with the owner and being built (2026-12-14): steps 1-6 of §13 are done; see `docs/roadmap.md`.** Inputs: `docs/legacy-audit.md`
(what clients use today), the confirmed scope in `docs/research-plan.md`, and Square's catalogue model
(Items → Variations → Modifier lists, Locations, Devices), which the owner knows.

Sections: 1 principles · 2 business structure · 3 catalogue · 4 inventory · 5 orders, payments and adjustments ·
6 trading sessions and reports · 7 devices, printing, Square · 8 staff · 9 settings · 10 admin · 11 server
layout · 12 legacy coverage · 13 migration from the current code · 14 open questions.

---

## 1. Principles
1. **One model, designed whole.** Every feature hangs off the entities below; nothing gets its own
   side table without a place in this doc.
2. **Ledgers, not counters, wherever money or stock moves.** Payments, refunds, adjustments and stock movements
   are append-only rows. Totals are derived from them. That is what makes auditing possible.
3. **Snapshot at sale time, query relationally.** Order lines are real rows (for reports), and each copies the
   names, prices, tax and cost as sold, so later catalogue edits never change history.
4. **Fulfilment and money are separate.** An order has a *payment state* (money) and a *status* (kitchen).
   The legacy system mixed them ("Cash required" was a status); Hatch doesn't.
5. **Settings are typed and layered.** Account → brand → location → device, each validated by a Zod schema
   with defaults (§9). No scattered option keys.
6. **One shape for every server module** (§11): schema, inputs, service, actions, tests. Tenancy and role
   checks live at one boundary.
7. **Function first, design later.** Admin uses plain semantic HTML styled by a classless CSS file (§10), so it
   looks orderly with no design effort until the design pass.

Conventions from `CLAUDE.md` still hold: integer pence, basis points, `tenant_id` on every row, UTC storage,
London display, ids as UUID text.

---

## 2. Business structure

```
Account (tenant)                 the operator; subdomain, users, billing
 ├─ Brand                        a trading business/truck; own Square account, menus, devices, takings
 │   ├─ Square connection        OAuth tokens, merchant id, Square location id
 │   ├─ Menus                    which catalogue items this brand sells, in what order
 │   ├─ Devices                  kiosks, KDS screens, printers, card terminals
 │   └─ Trading sessions         one open period of trading at a location (the "day")
 └─ Location                     a pitch/site: address, opening hours, closures, settings overrides
```

| Table | Key columns | Notes |
|---|---|---|
| `tenants` (account) | slug, name, timezone | Unchanged role: the isolation boundary. Every row below carries `tenant_id` |
| `brands` | name, legal name, logo key, receipt header/footer, vat_number (nullable), sort | One account, many brands. The audited client has two |
| `payment_connections` | brand_id, provider, environment (one live, one test per brand), merchant_id, location_id, access/refresh token (encrypted), expires_at | OAuth per brand (D34, D49). Webhooks are routed by the object they are about → business |
| `locations` | name, address, notes, active | Shared across the account's brands (two trucks can use the same pitch) |
| `location_hours` | location_id, weekday, opens, closes | Several rows per day = split sessions (legacy: morning + afternoon) |
| `location_closures` | location_id, date, reason | Special closing days |

**Why brand, not tenant, for Square:** each truck/company has its own Square account and its own takings, but
one owner and one set of staff. A tenant per brand would split users, ingredients and reports that the owner
wants together. Square itself does the same (one seller, many locations).

**Where is the truck today?** The open *trading session* (§6) says brand X is trading at location Y. Orders,
reports and location-level settings follow from it. Staff open and close ordering from the KDS (§6); opening
hours and closures are **shown to customers** (QR/online pages) and never block the kiosk. Whether hours should
also gate QR ordering is decided with QR ordering.

---

## 3. Catalogue

**Shared by the account** (confirmed); brands choose what they sell through menus.

```
Category ─< Item ─< Variation ── tax rate, cost, recipe
             │
             └─< ItemModifierList >── ModifierList ─< Modifier ── price, recipe
                       └─< ItemModifierOverride (per item: price, default, hidden)
Menu (per brand) ─< MenuSection ─< MenuItem → Item
```

| Table | Key columns | Notes |
|---|---|---|
| `categories` | name, sort | Reporting group ("Burgers", "Drinks"). Also the default menu sections |
| `items` | category_id, name, description, image_key, allergens (json), tags (json), badge, quick_add, sort, archived | `quick_add`: show "Add" alongside "Customise" when no choice is required |
| `variations` | item_id, name, price_pence, cost_pence (nullable), tax_rate_id (nullable), sku, sort, archived | Every item has ≥1. A single variation is shown without a size picker. Legacy "Single/Double" become two variations of one item |
| `modifier_lists` | name, description, min_select, max_select, display (chips/buttons/images) | Reusable library: "Add to burger", "Remove from burger", "Choose a sauce" |
| `modifiers` | list_id, name, short_description, image_key, price_pence, allergens (json), is_default, sort, archived | Allergens the modifier adds (e.g. cheese → milk) |
| `item_modifier_lists` | item_id, list_id, sort, min_select/max_select override (nullable) | Attach a list to an item |
| `item_modifier_overrides` | item_id, modifier_id, price_pence (nullable), is_default (nullable), hidden | Legacy "override price for this product" and per-product defaults |
| `tax_rates` | name, rate_bp, sort | e.g. Standard 20%, Zero 0%. Prices are always VAT-inclusive (UK consumer pricing). Ignored for brands without a VAT number |
| `menus` | brand_id, name, is_default | A brand's menu. Several per brand allowed (event menu, breakfast) |
| `menu_sections` | menu_id, name, sort | Defaults to the categories; can differ (e.g. "Meal deals") |
| `menu_items` | section_id, item_id, sort | Item can appear in several menus/sections |
| `sold_out` | brand_id, target (variation/modifier), target_id, set_by, set_at | Per brand, so one truck running out doesn't hide it on the other. Cleared at session close (setting) |

**Which menu shows where:** location settings (§9) pick the brand's menu for that location, defaulting to the
brand's default menu. That covers legacy "products per location" and "hide products not at current location".
Time-of-day menus can come later via a schedule on `menus` without changing the shape.

**Cost and margin:** a variation's cost is its manual `cost_pence`, or, when it has a recipe and every
ingredient has a cost, the recipe cost. Modifiers add their recipe cost. Both are snapshotted on order lines.

**Allergens:** the 14 UK allergens (existing `src/server/menu/labels.ts`) on items **and on modifiers**
(confirmed for MVP). The kiosk shows each modifier's allergens next to it, and the product sheet shows the
combined allergens of the item plus the chosen modifiers, updating as choices change. Order lines snapshot the
combined list so receipts and the KDS can show it.

---

## 4. Inventory

| Table | Key columns | Notes |
|---|---|---|
| `ingredients` | name, unit (each/g/ml), cost_pence_per_unit (per 1 each, or per 1000 g/ml), low_stock_at, archived | Defined once per account. "Coke can" is an ingredient too (unit each) |
| `variation_recipes` | variation_id, ingredient_id, qty | What one of the variation uses |
| `modifier_recipes` | modifier_id, ingredient_id, qty (±) | Extras add, removals subtract (existing D22 behaviour) |
| `stock_levels` | brand_id, ingredient_id, quantity | Stock is physical: it lives on a truck, so **per brand/truck** (confirmed). Derived cache of the ledger, updated in the same batch |
| `stock_movements` | brand_id, ingredient_id, delta, kind, reason_id, order_id, session_id, user_id, at | Ledger. Kinds: `sale`, `void_restock`, `refund_restock`, `delivery`, `waste`, `count` (correction to a counted figure), `transfer` |

Legacy "extra linked to a product (takes its stock)" maps to a modifier recipe using the same ingredient as the
product. Items with no recipe are unlimited. Availability, the basket-wide check at checkout and "taken when
paid" stay as in D22.

---

## 5. Orders, payments and adjustments

### Orders
| Table | Key columns | Notes |
|---|---|---|
| `orders` | brand_id, location_id, session_id, channel (kiosk/qr/web/staff), device_id, number, business_date, status_id, payment_state, customer_name, note, subtotal/tax/tip/total/cost pence, created_at, paid_at, closed_at | Number is short, per brand per business date. `payment_state` is derived from payments/adjustments and stored for querying |
| `order_lines` | order_id, item_id, variation_id, item_name, variation_name, category_name, quantity, unit_pence, modifiers_pence, line_pence, tax_rate_bp, tax_pence, cost_pence, done_at | Snapshot columns. `done_at` = KDS item tick |
| `order_line_modifiers` | line_id, modifier_id, list_name, name, price_pence, cost_pence | Rows, not JSON, so "how many added bacon" is a query |
| `order_events` | order_id, kind, from/to, user_id, device_id, data (json), at | Audit trail: created, paid, status changed, reprinted, voided, refunded, comped, cash collected |

**Payment states:** `open` (basket sent, awaiting payment) → `awaiting_cash` | `paid` → `part_refunded` |
`refunded` | `voided`; also `failed`/`expired` for abandoned terminal checkouts. Only paid (or awaiting cash,
setting-controlled) orders reach the KDS and take stock.

**Statuses (fulfilment):**
`order_statuses`: name, colour, sort, `alerting` (flash, show first), `on_kds`, `closed` (drops off the KDS),
`customer_visible`. Tapping an order on the KDS moves it to the next status by sort. Closed orders hide after N
seconds (KDS setting). Defaults seeded per account: New → Preparing → Ready → Collected.

### Payments
| Table | Key columns | Notes |
|---|---|---|
| `payments` | order_id, brand_id, tender (card_terminal / card_online / cash), amount_pence, tip_pence, state, provider, provider_checkout_id, provider_payment_id, device_id, collected_by, collected_at, created_at | Many per order allowed (split later). Cash: created `pending` at checkout; staff mark **collected** (or the order is voided). Card: state from the provider (webhook, or Hatch asking) only (D49) |
| `refunds` | payment_id, amount_pence, state, provider_refund_id, adjustment_id, created_at | Card refunds go to the provider; cash refunds are recorded as cash out of the till |

### Adjustments: void, refund, comp
One table, three kinds, always with a reason, for auditing:

| Kind | Meaning | Money | Stock (default) |
|---|---|---|---|
| **void** | Order or line cancelled before it's made (e.g. accidental order) | Full refund if paid | Restocked |
| **refund** | Money back after it was made (e.g. unhappy customer) | Refund of chosen amount/lines | Not restocked |
| **comp** | Food given free (staff meal, complimentary) | If paid, refunded; reported as comp value, not revenue | Not restocked (it was eaten) |

`adjustments`: order_id, line_id (nullable = whole order), kind, amount_pence, reason_id, note, restock (bool),
user_id, at. `reasons`: kind, label, sort, active (preset lists, legacy had five). Staff pick a reason; the
amount and restock default by kind and can be changed by managers. Reports show each kind separately.

**Staff meals rung through without paying** (confirmed). When a staff member is signed in on a kiosk (or the
admin "new order" page), checkout shows an extra **Comp** option next to card and cash. They pick a comp reason
(Staff meal, Complimentary...); the order goes to the kitchen like any other, takes stock, records a whole-order
comp adjustment with their name, and creates no payment. This replaces the legacy workaround of refunding the
order afterwards, which made cash and card totals wrong. Roles decide who may comp, and a setting can cap comps
per staff member per day later if needed.

### Checkout flow (kiosk, card)
1. Browser sends ids and quantities; server prices it (existing pure pricing, extended for variations, overrides
   and tax), checks stock and plugin `checkout.validate`, creates the order (`open`) with lines.
2. Server creates a Square Terminal checkout on the kiosk's paired terminal (tip and receipt prompts from
   settings), stores a `payments` row (`pending`).
3. Square webhook → payment `completed` → order `paid`, number allocated, stock movements written, first status
   set, print jobs queued, Durable Object broadcasts. Cancel/timeout → `failed`; kiosk offers retry or cash.
4. Cash: order goes `awaiting_cash` with a number and **goes to the kitchen straight away** (confirmed). On the
   KDS it is **pinned to the very top** with a "Collect £x cash" alert, above alerting statuses. Staff tap
   **Collected**; the order then drops into the queue in its normal place (by time ordered) like every other
   order. Not collected → staff void it with a reason.

---

## 6. Trading sessions and reports

`trading_sessions`: brand_id, location_id, business_date, opened_at/by, closed_at/by, opening_float_pence,
counted_cash_pence, notes. One open session per brand at a time.

**Staff control ordering from the KDS, not a schedule** (confirmed). Trucks put the tablet out when ready and
take it in when done, so:
- **Open ordering** (KDS button): opens the session at a location (pre-filled with the last one used, one tap
  to confirm or change). Kiosks start taking orders.
- **Pause** (KDS button, as in the legacy system): stop new orders for N minutes or until resumed, with a
  message on the kiosk ("Please wait whilst we catch up"). Paused time is logged on the session.
- **Close ordering** (KDS button): kiosks show "closed"; open orders can still be finished; staff are offered
  the end-of-day report to print and the cash count. Closing ends the session.
- If nobody opened ordering, the first order opens the session at the last location (so nothing is ever
  blocked); a session left open closes itself at the business-day rollover.

Opening hours (§2) are only shown to customers for now.

**End-of-day report** = the session report, printable (CloudPRNT) and on screen:
orders and items sold · gross sales, tax, net · totals per tender · tips · voids, refunds and comps (count,
value, each with reason) · cash expected vs counted · cost and margin · top items. Also runnable for any date
range, brand or location.

**Reports section:** sales by day/brand/location/session · items and modifiers (qty, revenue, cost, margin) ·
categories · tenders and tips · adjustments with reasons and staff · stock movements and waste. All with CSV
export and a printable page (no PDF library, D8).

---

## 7. Devices, printing, Square

`devices`: brand_id, kind (`kiosk` / `kds` / `printer` / `terminal`), name, pairing_code, paired_at,
last_seen_at, token_hash (kiosk/KDS), external_id (Square device id or printer MAC), linked devices
(`kiosk_terminal_id`, `kiosk_printer_id`, `kds_printer_id`). Device settings come from §9 at device scope.

- **Kiosk / KDS screens** pair by entering a code shown in admin; the device then holds a long-lived device
  token (not a staff login). Staff still sign in on the KDS for refunds/voids (role check).
- **Terminal:** Square Devices API device code, created from the brand's connection.
- **Printer:** Star CloudPRNT polls `/api/cloudprnt` with its MAC; `print_jobs` (device_id, kind
  receipt/kitchen/report, order_id, payload, state, attempts, created_at, printed_at). Clear queue = cancel
  pending jobs. Receipts include brand header, location, order number, lines with modifiers, totals, VAT
  breakdown when registered, footer.
- **Square:** `src/modules/square/` owns OAuth (per brand), token refresh (cron), Terminal checkouts, refunds,
  webhook verification. Sandbox vs production per connection.

---

## 8. Staff

`users` (existing) plus `role`: `owner` (everything), `manager` (adjustments, reports, stock, menu sold-out,
staff), `staff` (KDS, sold out, cash collected, counts), `platform`. `user_brands` limits a user to some brands
(none = all). Optional 4-digit PIN for quick sign-in on shared KDS screens, alongside the password (later).

---

## 9. Settings model

`settings`: tenant_id, scope (`account` / `brand` / `location` / `device`), scope_id, group, value (json),
updated_by, updated_at. Each group is a Zod schema with defaults in its module. Reading a setting resolves
**device → location → brand → account → default**; each scope only stores the fields it overrides. The admin
form for a group shows inherited values and an "override here" toggle.

| Group | Fields (from legacy + new) | Usual scope |
|---|---|---|
| `business` | timezone, currency display, business day starts at (e.g. 04:00) | account |
| `brand` | receipt header/footer, logo, VAT number (on `brands`) | brand |
| `ordering` | **busy status** (quiet/normal/busy + message), default pause length + pause message, closed message, menu to use (open/paused/closed is live state on the session, set from the KDS) | brand, location |
| `kiosk` | splash on/off, logo (brand or custom), pre-heading, heading, tap text, start target (menu/section), inactivity reset (minutes) + warning (seconds), return after order (seconds), thank-you texts, show location, ask for customer name, tenders offered (card/cash), quick add on/off | brand, device |
| `kds` | sounds, show prices, hide closed after (s), auto-print on/off, which statuses show | device |
| `payments` | tipping on terminal, prompt for receipt on terminal, cash accepted | brand, location |
| `printing` | auto-print trigger (on paid), copies, header title, logo top/bottom, buzzer start/end, print SKU, print notes | device |
| `stock` | clear sold-out at session close, low-stock alerts on KDS | brand |

Lists that are really entities stay tables, managed under Settings: order statuses, reasons, tax rates.

---

## 10. Admin information architecture

Left sidebar, with a **brand switcher** at the top (All brands / Brand A / Brand B) that filters lists and
reports. Owner sees everything; staff only see the parts their role allows.

| Section | Pages | What it does |
|---|---|---|
| **Home** | Today | Open sessions, sales so far, cash due, low stock, devices offline |
| **Orders** | List · Order | Filter by date/brand/location/status/payment state; order page shows lines, payments, timeline (`order_events`), actions: void, refund, comp, mark cash collected, reprint |
| **Catalogue** | Items · Item · Categories · Modifier lists · Menus | Item page: details, variations (price, cost, tax, recipe), modifier lists with per-item overrides, allergens/tags/badge, photo, quick add. Menus: sections and items per brand |
| **Inventory** | Ingredients · Stock · Movements | Stock page per brand: counts, delivery, waste (with reason); movements ledger with filters |
| **Reports** | End of day · Sales · Items · Margin · Adjustments · Stock | §6 |
| **Locations** | List · Location | Address, opening hours, closures, location settings overrides, menu choice |
| **Devices** | List · Device | Pair kiosk/KDS/printer/terminal, link kiosk to terminal and printer, device settings, last seen |
| **Staff** | List · Person | Invite, role, brands, disable |
| **Settings** | Business · Brands (incl. Connect Square) · Ordering · Kiosk · KDS · Payments · Printing · Order statuses · Reasons · Tax rates · Plugins | Generated from the Zod groups where possible |

**UI approach for now:** Pico CSS (one classless stylesheet, no JavaScript, served as a static asset, not a UI
framework) for admin pages, plus a small layout file for the sidebar. Kiosk and KDS keep their own CSS. Needs a
`decisions.md` entry when adopted; replaced by Hatch's own design tokens in the design pass.

---

## 11. Server module layout

```
src/modules/
  tenancy/      tenants, brands, locations, hours, closures
  catalogue/    categories, items, variations, modifier lists, overrides, menus, sold out, tax rates
    pricing/    pure basket pricing (moved from src/server/pricing, extended)
  inventory/    ingredients, recipes, stock levels + movements (pure maths from src/server/stock)
  orders/       orders, lines, statuses, numbering, events, adjustments, reasons, checkout
  payments/     payments, refunds, cash collection
  sessions/     trading sessions, end-of-day figures
  reports/      read-only queries + CSV/printable renderers
  devices/      devices, pairing, device tokens
  printing/     print jobs, CloudPRNT protocol, receipt + report markup
  square/       OAuth, Terminal, refunds, webhooks
  staff/        users, roles, brand access (auth primitives stay in src/server/auth)
  settings/     settings store, resolver, group registry
  live/         TruckHub Durable Object, socket tickets, broadcasts (from src/server/kds)
  plugins/      plugin API + registry
src/server/     cross-cutting only: db, auth, context, errors, time, media
src/actions/    index.ts re-exports each module's actions
```

Each domain module has the same files:

| File | Contains |
|---|---|
| `schema.ts` | Its Drizzle tables (`src/db/schema.ts` re-exports all, for drizzle-kit) |
| `inputs.ts` | Zod input schemas, shared by actions and forms |
| `service.ts` | All reads/writes. Every function takes a `Ctx` (`{ db, tenantId, user, brandId? }`) and enforces tenancy |
| `actions.ts` | Astro Actions: parse input → `requireRole` → call service → emit events. No queries here |
| `events.ts` | Domain events it emits (`order.paid`, `menu.changed`, `stock.low`...) |
| `*.test.ts` | Vitest for pure logic and services (D1 via the local binding in tests where needed) |

**Rules:** pages and actions never import Drizzle tables directly, only services. Modules talk through each
other's services or events, never each other's tables. One error type (`AppError` with code
`not_found`/`conflict`/`invalid`/`forbidden`) mapped once to Action errors. Events fan out to the Durable
Object, the print queue and plugins after the write commits.

---

## 12. Legacy coverage

Every active custom (dgit) plugin and the kiosk theme, feature by feature. "Built" = exists in current code
(will be moved, not rewritten).

| Legacy plugin | Feature | In Hatch |
|---|---|---|
| **Kiosk** | Kiosk mode for a kiosk login | Kiosk device pairing + device token (§7) |
| | Kiosk device list with regenerable device code | `devices` + pairing code (§7) |
| | Splash screen: logo type/custom logo, pre-heading, heading, tap text, tap target | `kiosk` settings (§9) |
| | Inactivity reset with countdown popup; disabled during payment | `kiosk` settings; kiosk client |
| | Return to start N seconds after order | `kiosk` settings |
| | Payment methods offered on kiosk | `kiosk.tenders` |
| | Checkout fields offered on kiosk | `kiosk.ask_customer_name` (no billing address needed) |
| | Quick actions (add vs customise) per product | `items.quick_add` + `kiosk.quick_add` |
| | Basket cleared on start | Built (kiosk basket) |
| | Mark order as kiosk order | `orders.channel` + `device_id` |
| **Kiosk theme** | Kiosk menu, product, checkout, payment wait, thank-you with number | Built in part (kiosk page); thank-you texts from settings |
| | Header/footer menus, site logo | Brand logo; kiosk layout |
| | Pause kiosk N minutes with message (older theme) | KDS **Pause** button + `ordering` pause message (§6) |
| | Busy status quiet/normal/busy (older theme) | `ordering.busy_status` |
| | Show current location, start/thank-you texts | `kiosk` settings + session location |
| **Product extras** | Global extras library: name, price, image, short description | `modifiers` in `modifier_lists` |
| | Extra linked to a product: inherit name/price, take its stock | Modifier recipe on the same ingredient (§4) |
| | Groups per product: name, description, single/multi choice, button display | `item_modifier_lists` + list min/max/display |
| | Default selected, show image, per-product price override | `item_modifier_overrides`, list display |
| | Reusable group template targeting products/categories | Modifier lists are reusable by design |
| | Extras priced into the basket and stored on the order line | Pricing + `order_line_modifiers` |
| | Stock check/adjust for extras | Recipes + stock movements |
| **Custom order statuses** | Statuses as data | Built; add flags (§5) |
| | "Paid" flag (reduce stock, count as sale) | Replaced by payment state (§5) |
| | Default status for cash orders | `awaiting_cash` payment state |
| **KDS** | Live list of today's orders | Built (WebSocket) |
| | Status colour, alerting (flash + first), tap to progress | `order_statuses` flags |
| | Hide completed after N seconds | `kds.hide_closed_after` |
| | Set any status from order menu | KDS order menu |
| | Refund with preset reasons and confirm | Adjustments (void/refund/comp) + `reasons` |
| | Sounds on/off, prices on/off | `kds` device settings |
| | Staff "can use KDS" flag | Roles (§8) |
| | Tick off items (Vue KDS) | `order_lines.done_at` |
| | Low-stock list (Vue KDS) | Built (`/kds/stock`) |
| **Square Terminal gateway** | Several Square accounts, active-account switch | `payment_connections` per brand (§2) |
| | Sandbox/production, app id, token, location, device | OAuth connection + terminal device |
| | Terminal checkout, poll + webhook, completed/cancelled | Webhook-driven checkout (§5) |
| | Tipping option | `payments.tipping` + `payments.tip_pence` |
| | Prompt for receipt | `payments.prompt_receipt` |
| | Status after payment (first KDS status) | First status by sort |
| | Payment method title/description on kiosk | Kiosk tender labels |
| | Refunds via Square | `refunds` via `square` module |
| **Store locations** | Locations with weekly hours (split), closures | `locations`, `location_hours`, `location_closures` |
| | Current location | Open trading session's location (§6) |
| | Products per location, hide others | Menu per location (§3) |
| | Location stored on order, shown on receipt, filter orders | `orders.location_id`, receipt, filters |
| | End-of-day per location | Session/location reports (§6) |
| **Star CloudPRNT (modified)** | Printer polling, queue, multiple printers, rename | `devices` (printer) + `print_jobs` |
| | Print on order paid ("thank you" trigger), copies, header title, logos, buzzer, SKU, notes | `printing` settings |
| | Reprint from KDS, auto-print toggle, clear queue | KDS order menu, `kds.auto_print`, clear jobs |
| | End-of-day report printed from KDS | Session report → print job (§6) |
| **Cost of goods** (third party) | Cost per product, snapshotted on order lines, profit reports | Variation cost / recipe cost, `order_lines.cost_pence`, margin reports |
| **dgit manager / support** | Licensing and docs | Not needed (hosted service + docs) |
| Inactive: **time windows** | Slot length, orders per slot, days ahead | `time-slots` plugin, later |
| Inactive: **Vue KDS views** | Saved views | KDS filters, later |

---

## 13. Migration from the current code

No production data exists, so the schema can be rewritten as one new migration and the demo seed redone. The
Playwright suite is the safety net: keep it green at every step, updating selectors where pages move.

1. **Skeleton:** `src/modules/` with `Ctx`, `AppError`, settings store + resolver; Pico CSS + admin layout
   with sidebar. Move existing code into modules without behaviour change (pricing, stock, auth, live,
   menu admin). Tests green.
2. **Structure:** brands, square_connections (empty), locations + hours/closures, trading sessions; `brand_id`
   on devices, orders, stock. Seed one demo account with two brands.
3. **Catalogue v2:** items/variations/tax rates, modifier lists + overrides, menus and sections, per-brand sold
   out. Migrate current products → items with one variation; option groups → modifier lists. Kiosk reads menus.
4. **Inventory v2:** ingredients with cost, recipes on variations, stock levels per brand + movements ledger.
5. **Orders v2:** order lines + modifiers as rows, events, payment state vs status, statuses with flags.
6. **Payments + adjustments:** payments table (simulated card + cash), cash collection, void/refund/comp with
   reasons and restock.
7. **Sessions + end-of-day report**, then the other reports.
8. **Devices + settings pages:** pairing, kiosk/KDS/ordering/printing settings wired into kiosk and KDS
   (splash, inactivity, pause, busy, sounds, item ticks...).
9. **Printing:** CloudPRNT queue, receipts, report printing.
10. **Square:** OAuth per brand, Terminal, webhooks, refunds (replaces the simulator, D15 stays for dev).
11. **Legacy importer** (for Phase 2): WooCommerce products/extras/groups/costs → catalogue v2.

Steps 1-7 give an end-to-end testable system with simulated payments; 8-10 reach legacy parity.

---

## 14. Owner decisions and open questions
Decided (2026-12-14):
- Catalogue **shared** across brands; brands pick items through menus.
- Stock tracked **per truck** (brand).
- Ordering is **opened, paused and closed from the KDS**; hours are informational (QR gating decided later).
- Cash orders **go to the kitchen at once**, pinned to the top of the KDS until cash is collected, then queue
  normally.
- Staff can **comp their own meals at checkout** when signed in (a Comp option with a reason), rather than
  paying and refunding.
- Order statuses are **per account**, shared by all brands.
- **Modifiers carry their own allergens** in MVP; the kiosk shows the combined list.

Still open: none blocking. Smaller choices are made during the build and recorded in `docs/decisions.md`.
