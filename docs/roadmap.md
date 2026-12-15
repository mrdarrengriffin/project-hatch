# Roadmap

The plan follows `docs/design.md` §13 (migration steps). Earlier feature-by-feature work (sign-in, menu admin,
live menu, ingredient stock) was rebuilt onto the redesigned model on 2026-12-14; its decisions (D19-D22) still
describe the parts that carried over.

## Done: the redesign, steps 1-6 (2026-12-14)
- **Structure (D24-D26):** one module per domain in `src/modules/`, shared `Ctx`, one `AppError`, `guarded`
  actions, typed settings layered account → brand → location → device, Bootstrap CSS for the admin.
- **Data model (D27):** schema rewritten per module as one fresh migration. Account → brands → locations;
  trading sessions; shared catalogue with items, sizes (variations), reusable modifier lists with per-item
  overrides, per-brand menus, VAT rates, per-brand sold-out; ingredients with costs, recipes on sizes and
  modifiers, stock per truck with a movements ledger; orders with lines and modifiers as rows, audit events,
  per-brand daily numbers; payments and refunds; void/refund/comp adjustments with preset reasons; devices.
- **Kiosk:** brand menus, size picker, modifiers with allergens combined live, quick add, card (simulated),
  cash at the window, staff comps, paused/closed/busy banners, splash screen, inactivity reset with countdown,
  thank-you texts from settings.
- **KDS:** open (at a location), pause, resume and close ordering (D28); cash orders pinned until collected;
  alerting statuses; item ticks; set any status; void and comp with reasons; sound and price toggles.
- **Admin:** Today, Orders (filters, detail with lines, VAT, cost, payments, adjustments, timeline, and void /
  refund / comp / cash collected), Items, Modifier lists, Menus, Ingredients & stock (counts, deliveries, waste,
  movements), Settings (every group, per business or per brand).
- **Tests:** 114 unit tests; 14 Playwright flows covering guards and roles, card / declined / cash / comp /
  void orders on the KDS, building an item with sizes and lists onto a menu, live price and sold-out changes,
  pause / resume / close / reopen, the 50 → 40 → 30 patty example and the shared last patties.

## Done: reports, step 7 (2026-12-15)
End of day per trading session (takings, tenders, tips, voids / refunds / comps by reason, items, cost and
margin, cash-up against float and counted cash), the same figures for any date range, items CSV, print from the
browser (D30). Float on Open and cash count on Close from the KDS.

## Next
1. **Devices (step 8):** pairing codes, device tokens for kiosks and KDS screens (replacing `?brand=`), device
   settings (KDS sounds/prices become device settings), last seen.
2. **Staff management:** add, disable, reset; brand access; roles including manager.
3. **Admin for the remaining lists:** locations (hours, closures), reasons, tax rates, brands. (Order statuses: done.)
4. **Printing (step 9):** CloudPRNT queue, receipts, auto-print, reprint, clear queue, end-of-day print.
5. **Square (step 10):** OAuth per brand, Terminal checkouts (tips, receipt prompt), webhooks, refunds.
6. **Legacy importer (step 11):** WooCommerce products, extras and costs into the catalogue.

## Phase 2: Migrate clients
- Import each client's catalogue and settings; run Hatch alongside the legacy system for a service or two, then
  switch over and retire the WordPress site.

## Phase 3: QR ordering and billing
- QR ordering with Apple Pay / Google Pay / card, order number page, receipts.
- Platform fees via `app_fee_money` and the monthly minimum invoice.

## What's slow
The code moves quickly. The slow parts are outside it: Square sandbox testing and any app/fee approvals, testing
with real card machines and printers, Apple Pay domain verification, and fitting migrations around the trucks'
trading schedules.
