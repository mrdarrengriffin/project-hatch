# Features

**MVP** = needed for parity with the legacy WordPress/WooCommerce system so clients can move across.
**Later** = new, after migration.

> The audit of the legacy plugins is still pending: a backup of a client site will be provided, and every plugin
> and feature in it should be listed here before MVP scope is final.

## Parity with the legacy system
| Feature | Phase | Notes |
|---|---|---|
| Kiosk ordering on a tablet | MVP | Menu, categories, extras/modifiers, basket, checkout |
| Products, categories, extras, pricing | MVP | Admin; images in R2; sold-out toggle |
| Discounts / coupons | MVP | Codes, fixed or percentage, validity dates |
| Square Terminal payments | MVP | Device pairing (device code), checkout, webhook result (paid / failed / timed out) |
| Custom order statuses | MVP | Per tenant: name, colour, order, shown on KDS / to customer (e.g. awaiting prep, prepping, cooking, ready to collect) |
| Kitchen display (KDS) | MVP | Live open orders; tap to change status, cancel, refund, reprint |
| Star CloudPRNT receipt printing | MVP | Printer polls; reprint from KDS |
| Itemised sales reports | MVP | Date range, per location/event; CSV + printable (e.g. for events on military bases) |
| Order history and refunds in admin | MVP | |
| Online ordering on the truck's website | MVP | Covered by QR ordering if that's ready; otherwise basic web ordering |
| Opening times / ordering on-off | MVP | Pause ordering when busy |
| Multi-tenant platform admin | MVP | Create tenants, connect Square, devices |

## New
| Feature | Phase | Notes |
|---|---|---|
| QR ordering from customers' phones | Later | Apple Pay / Google Pay / card via Square Web Payments; order number page with live status |
| Email receipts + printable receipt | Later | Customer enters email at checkout |
| Platform fees (`app_fee_money`) per channel | Later | Configurable rates per tenant |
| Monthly minimum top-up invoice | Later | Cron + Square Invoices |
| Live KDS over WebSockets | MVP | Replaces the legacy polling |
