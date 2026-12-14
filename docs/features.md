# Features

**MVP** = needed for parity with the legacy WordPress/WooCommerce system so clients can move across.
**Later** = new, after migration.
**Core / Plugin:** plugins live in `src/plugins/` and are enabled per tenant (`docs/plugins.md`). The legacy
system also had these as separate WordPress plugins.

> The audit of the legacy plugins is still pending: a backup of a client site will be provided, and every plugin
> and feature in it should be listed here before MVP scope is final.

## Parity with the legacy system
| Feature | Phase | Where | Notes |
|---|---|---|---|
| Kiosk ordering on a tablet | MVP | Core | Menu, categories, extras/modifiers, basket, checkout |
| Products, categories, option groups, pricing | MVP | Core | Done: data model, server pricing, kiosk (D17); owner menu admin with R2 photos and staff sold-out switches (D20) |
| Allergens, dietary tags, badges | MVP | Core | 14 UK allergens per product, shown on the kiosk; tags (vegan, spicy...) and New/Sale badges |
| Discounts / coupons | MVP | Core | Codes, fixed or percentage, validity dates |
| Square Terminal payments | MVP | Core | Device pairing (device code), checkout, webhook result (paid / failed / timed out) |
| Custom order statuses | MVP | Core | Per tenant: name, colour, order, shown on KDS / to customer (e.g. awaiting prep, prepping, cooking, ready to collect) |
| Kitchen display (KDS) | MVP | Core | Live open orders; tap to change status, cancel, refund, reprint |
| Star CloudPRNT receipt printing | MVP | Core | Printer polls; reprint from KDS |
| Itemised sales reports | MVP | Core | Date range, per location/event; CSV + printable (e.g. for events on military bases) |
| Order history and refunds in admin | MVP | Core | |
| Online ordering on the truck's website | MVP | Core | Covered by QR ordering if that's ready; otherwise basic web ordering |
| Opening times / ordering on-off | MVP | Core | Pause ordering when busy |
| Staff sign-in and roles | MVP | Core | Done (D19): owner / staff / platform, guarded KDS and admin. Staff management page to do |
| Multi-tenant platform admin | MVP | Core | Create tenants, connect Square, devices |

## New
| Feature | Phase | Where | Notes |
|---|---|---|---|
| QR ordering from customers' phones | Later | Core | Apple Pay / Google Pay / card via Square Web Payments; order number page with live status |
| Email receipts + printable receipt | Later | Core | Customer enters email at checkout |
| Platform fees (`app_fee_money`) per channel | Later | Plugin `billing` | Configurable rates per tenant |
| Monthly minimum top-up invoice | Later | Plugin `billing` | Cron + Square Invoices |
| Live KDS over WebSockets | MVP | Core | Replaces the legacy polling |
| Ingredient stock with recipes | MVP | Core | Done (D22): stock items, product/option recipes, automatic sold out, basket-wide check at checkout, taken when paid, low-stock warning on the KDS, counts from admin or `/kds/stock`. Restock on refund/cancel to come with refunds |
| Live menu updates | MVP | Core | Done (D21): admin and stock changes reach kiosks, `/kds/stock` and admin screens immediately |
| Order time slots | Later | Plugin `time-slots` | Pick a collection slot at checkout; capacity per slot (legacy had a WooCommerce time-slot plugin) |
| Order tracker | Later | Plugin `order-tracker` | Customer status page updated live |
