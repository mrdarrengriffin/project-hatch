# Legacy system audit (2026-12-14)

From a full backup (files + database) of one live client site. Anonymised: no client, brand, product, location
or Square identifiers, and no figures. The backup itself lives outside the repo and must never be committed.

## What's installed
| Plugin | Author | Active | What it does |
|---|---|---|---|
| WooCommerce | WooCommerce | yes | Products, basket, checkout, orders, stock, refunds |
| woocommerce-kiosk + kiosk theme | own | yes | Kiosk mode: splash screen, inactivity reset, kiosk users, device codes, quick add |
| woocommerce-product-extras | own | yes | Modifiers ("extras" in groups) |
| woocommerce-custom-order-statuses | own | yes | Custom statuses with a "paid" flag |
| woocommerce-kds | own | yes | Kitchen display (polling): status taps, refunds, sounds, item ticks |
| woocommerce-square-terminal-payment-gateway | own | yes | Square Terminal checkout, polled + webhook; tipping; several Square accounts |
| woocommerce-store-locations | own | yes | Pitches with opening hours; products per location; "current location" |
| star-cloudprnt-for-woocommerce | Star, modified | yes | Receipts; KDS reprint, auto-print toggle, end-of-day report, clear queue |
| woocommerce-cost-of-goods | SkyVerge | yes | Cost per product, cost snapshotted on each order line, profit reports |
| woocommerce-square | WooCommerce | yes | Online card payments (barely used) |
| dgit-manager, dgit-support, bootstrap-icons, carbon-fields, wp-downgrade, jetpack | mixed | yes | Licensing, docs, icons, field framework, housekeeping. Nothing to carry over |
| woocommerce-kitchen-display-system (Vue) | own | **no** | Newer KDS: views, item ticks, low-stock list, actions menu. Replaced by the one above |
| woocommerce-order-time-windows | own | **no** | Pickup slots: length, orders per slot, days in advance |
| advanced reporting plugin | third party | **no** | |

WooCommerce taxes are **off** and coupons are **off** on this site. Almost every order is a kiosk order paid on
the Square Terminal; cash is a small share; online card payments are negligible. So the real product today is
**kiosk + terminal + KDS + printer + end-of-day report**.

## How it actually works

### Catalogue
- **Only simple products.** Sizes are separate products ("Single X" / "Double X"), each with its own price and
  cost. No variations. Hatch should fix this with variations, not copy it.
- **Categories** group products for the kiosk. **Allergens** are a product attribute; **tags** exist (vegan,
  gluten free) but are barely used.
- **Extras** are a global library: name, price, image, short description, optionally **linked to a product**
  (inherit its name/price, and take its stock when chosen).
- **Extra groups** are defined **per product** (name, description, single choice or multi-select, display as
  buttons, extras with "selected by default", "show image" and a **per-product price override**). There is also
  a reusable group template that can target products or categories. Typical groups: "Add to burger" (paid),
  "Remove from burger" (free removals), "Choose one" (single required choice).
- **Cost of goods** is filled in on most products and copied onto every order line at sale time, so margins are
  reportable. Owners care about this.
- **Stock** is WooCommerce's per-product counter, used on a few items only. Extras can be linked to a product to
  take stock from it. No ingredients or recipes.

### Several brands and Square accounts on one site
The site runs **two brands** (two menus with overlapping products) and stores **two Square accounts**, each with
its own application, location and terminal device, with an "active account" switch. So one operator can run
more than one brand/truck, and each needs its own Square location (and its own takings).

### Locations (pitches)
- A list of **locations**, each with weekly opening hours (morning and afternoon sessions per day) and **special
  closing days** with a reason.
- A **current location** setting; products can be limited to locations, and products not at the current location
  can be hidden.
- Orders are tagged with a location; the end-of-day report can be split by location.

### Kiosk
- **Splash screen**: logo (site or custom), pre-heading, heading, "tap to begin".
- **Inactivity reset** with a countdown popup; **return to start** N seconds after an order.
- **Pause the kiosk** for N minutes with a message ("please wait whilst we catch up"), from staff.
- **Busy status** (quiet / normal / busy) shown to customers.
- **Quick add** per product (add straight to basket) vs **customise** (open extras).
- Start-screen and thank-you texts; show the current location.
- **Kiosk devices** with a pairing code; kiosk users only see chosen payment methods and checkout fields.

### Payments
- **Square Terminal**: create a checkout on the paired device, poll + webhook for COMPLETED / CANCELED, then set
  the "paid" status. Optional **tipping** on the terminal. Option to **prompt for a receipt**.
- **Cash**: the order goes to a **"Cash required"** status; staff take the money and move it on.
- Refunds go back through Square.

### Order statuses and KDS
- Statuses are data: name and a **paid** flag (paid statuses reduce stock and count as sales). This site has
  "Cash required", "New order", "Preparing", plus WooCommerce's "Completed".
- The KDS configures, per status: **colour**, **alerting** (flash and show first), and the tap order (tap moves
  an order to the next status). Completed orders hide after N seconds.
- KDS features: sound on/off, prices on/off, **tick off individual items**, refund with **preset reasons**,
  reprint, auto-print on/off, print the **end-of-day report**, clear the print queue, low-stock list.
- Staff access is a per-user "can use KDS" flag.

### Refunds
Refunds are full-order with a preset reason. The reasons in use show that several are not really refunds:
**"Accidental order"** is by far the most common (a void just after ordering), and **"Staff meal"** /
**"Complimentary"** are comps. Hatch should model **void**, **refund** and **comp** separately, each with a
reason, and report them separately.

### Order record
Each order line stores the product, quantity, line total, cost, and a serialized copy of the chosen extras (group
name, extra id, name, price). Orders record payment method, kiosk flag, location, Square checkout id, receipt
printed, paid/completed times. Order numbers are WordPress post ids (long), not short daily numbers.

### End-of-day report (printed)
Date range; completed order count and total; **totals per payment method**; refunded orders with amount and
reason; printed time. Optionally per location.

## What this means for Hatch's design
1. **Variations** on products (size/portion), each with price, cost and recipe. Legacy faked them with products.
2. **Modifier groups** as reusable library objects attached to products, with per-product overrides (price,
   default, required). Matches what owners already do. Modifiers can draw on stock (ingredients in Hatch).
3. **Cost and margin** from day one: cost per variation (or computed from the ingredient recipe), snapshotted on
   each order line.
4. **Business → brands/trucks → locations.** One account may run several brands, each with its own Square
   location, menu and takings. Model it explicitly rather than with an "active account" switch.
5. **Locations and trading sessions:** where the truck is today, opening hours and closures, which menu is
   offered; orders and the end-of-day report belong to a session/location.
6. **Payments as their own records** (terminal, cash, later online), with cash as a first-class tender and an
   "awaiting cash" state, and tips recorded separately from sales.
7. **Void / refund / comp** as distinct actions with preset reasons.
8. **Order statuses as data** with flags: counts as paid/sale, alerting, shown on KDS, closed; plus item-level
   ticks on the KDS.
9. **Kiosk and KDS settings** as typed settings groups (the lists above are the settings pages).
10. **VAT must be optional per business** (this client isn't charging it), but supported per item for those who
    are.
11. Not used, so not MVP: coupons, online ordering, pickup time slots.
