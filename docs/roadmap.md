# Roadmap

The plan follows `docs/design.md` §13 (migration steps). Earlier feature-by-feature work (sign-in, menu admin,
live menu, ingredient stock) was rebuilt onto the redesigned model on 2026-12-14; its decisions (D19-D22) still
describe the parts that carried over.

## Where things stand (2026-12-18)
- **Working locally:** one brand per business for now (D35; the model supports several); catalogue (items, sizes,
  modifier lists, menus); kiosk (card, cash; kiosks and the KDS pair by a code, D43); live KDS (open/pause/close,
  cash pinned, void/refund/comp; redesigned, D47); admin (orders, catalogue, stock per truck, settings, end-of-day and
  sales reports, staff and access with role permissions); receipt printing (Star CloudPRNT, D33).
- **Payments:** Square end to end (Connect Square live or test mode, card machines, Terminal payments, refunds,
  D34-D38), now behind the payment provider interface with several card providers connectable (D49).
- **Console** (platform admin, D46, #12): businesses, owner invites, support access, health board and problems log,
  AI settings per business (D50), platform settings: a notice to every business and what new businesses start with (D51).
- **AI menu photos** (#11, D52): Enhance photo on the item page and Enhance all photos; staff approve each result and
  their own photo is kept; each run's cost is recorded. Not yet: option photos, the warm style, allowances and billing.
- **Next:** admin restructure continues (`docs/structure.md`);
  the standalone card machine provider (D49).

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

## Done: devices, printing and Square, steps 8-10 (2026-12-15 to 12-17)
Kiosks join through the KDS (D32); Star CloudPRNT receipts, logo, auto-print, reprint and printer health (D33, D41);
Square OAuth, Terminal payments, webhooks and refunds (D34-D38); card machines as devices assigned to kiosks, with
health (D40); one status per device on the KDS, Devices and Today (D41); pause and close wait for a customer (D42).

## Done: staff and access (2026-12-17)
Admin accounts with roles and permission toggles; the KDS as a paired device with its own rules, an optional
screen PIN and manager PINs for refunds; kiosks and KDS screens pair by a code opened in the admin or on the KDS (D43).

## Done: the last settings pages (2026-12-17)
Locations (details, weekly opening hours typed per day, days closed, stop using), Reasons (cancel, refund, free,
waste; removing a used one keeps it in history) and VAT rates (percent; delete only when unused).

## Next
1. **Words on screen:** rename to the agreed words in `docs/structure.md`.
2. **Later (issues):** pause from the admin (#8), legacy importer (#9), several printers (#6), Square sandbox e2e
   (#7), design system (#4), plugins (#5).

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
