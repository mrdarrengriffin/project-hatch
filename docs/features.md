# Features

**MVP** = needed for parity with the legacy WordPress/WooCommerce system so clients can move across.
**Later** = new, after migration.
**Core / Plugin:** plugins live in `src/plugins/` and are enabled per tenant (`docs/plugins.md`). The legacy
system also had these as separate WordPress plugins.

The parity list comes from the audit of a live client site: `docs/legacy-audit.md`. Status notes refer to the
current code, which is being restructured (`docs/research-plan.md`).

## Parity with the legacy system
| Feature | Phase | Where | Notes |
|---|---|---|---|
| Kiosk ordering on a tablet | MVP | Core | Built on the new model: brand menus, sizes, modifiers, basket, card (simulated), cash, staff comps |
| Kiosk splash screen, inactivity reset, return after order | MVP | Core | Built, from kiosk settings (custom logo upload still to do) |
| Kiosk design (lab round 4) | MVP | Core | Built: categories across the top, Popular first, two-up rows with allergen tags, basket with photos and +/-, item sheet, full-screen paying and order number. Day or night colours (setting: day, night, or automatic between two times; customers can switch). Welcome, paused and closed screens: the truck, how ordering works and a start button beside a Popular dish photo. Allergy filter and language switch still to do |
| Kiosk pause ("catching up") and busy status | MVP | Core | Built: pause/resume/close from the KDS (D28); busy message from ordering settings |
| Quick add vs customise per product | MVP | Core | Built |
| Items, sizes, categories, pricing | MVP | Core | Built: items with sizes (variations), VAT rate per size |
| Modifier lists as a reusable library | MVP | Core | Built, with per-item price / default / hidden overrides and per-item min/max |
| Allergens, dietary tags, badges | MVP | Core | Built, including allergens on modifiers, combined live on the kiosk and copied onto order lines |
| Cost of goods and margin | MVP | Core | Built: cost per size or from the recipe, copied onto order lines; margin shown in the item editor. Reports to do |
| Several brands / Square accounts per business | MVP | Core | Built: brands with their own menus, stock, numbers and takings. Square connection per brand to do |
| Locations (pitches), opening hours, closures | MVP | Core | Weekly hours (split sessions), closing days, current location, products per location |
| Square Terminal payments | MVP | Core | Device pairing, checkout, webhook result; optional tipping |
| Square test mode | MVP | Core | Built (D44): a TEST MODE strip on kiosk, KDS and admin; orders taken in test mode are marked and left out of reports and takings |
| Cash payments | MVP | Core | Built: to the kitchen at once, pinned on the KDS until collected |
| Custom order statuses | MVP | Core | Built: per account, with alerting / closed flags; managed under Settings → Order statuses; set from the KDS or the admin order page |
| Kitchen display (KDS) | MVP | Core | Built, redesigned (D31) and restyled (D47: card tickets, Public Sans, neutral greys in day or night, header in the status colour, "Late" in words, short extras, Ready strip): legacy-style ticket with live timer and compact mode, T2 bar, tabs by order type or status, notifications (low stock, failed payments), ticket menu for status / void / comp |
| Void / refund / comp with preset reasons | MVP | Core | Built: void, refund and comp on the KDS and in the admin, with restock choice. Staff meals are cash orders refunded as "Staff meal" (D32). Reasons managed under Settings → Reasons (cancel, refund, free, waste) |
| Star CloudPRNT receipt printing | MVP | Core | Auto-print toggle, reprint from KDS, clear queue |
| End-of-day report | MVP | Core | Built on screen and printable from the browser, per trading session with float and counted cash (D30). Receipt-printer version comes with CloudPRNT |
| Itemised sales reports | MVP | Core | Built: any date range per brand, items with cost and margin, CSV export, printable. Per-location filter to do |
| Order history in admin | MVP | Core | Built: filters, detail, timeline |
| Staff sign-in and roles | MVP | Core | Built (D19, D43): owner, manager, staff; Settings → Staff and access adds people, changes roles, sets passwords and PINs, stops sign-ins, and chooses what managers and staff can do (seven permissions) |
| Receipt printing (Star CloudPRNT) | MVP | Core provider | Built (D33): printers join through the KDS with a printed code; auto-print new orders, reprint, test print, paper-out alerts. Receipt editor, logos and kitchen/customer copies to do |
| Kiosk devices | MVP | Core | Built (D32, D43): staff open a 6-digit pairing code in the admin or on the KDS and type it on the tablet (/pair); rename, offline, remove, last seen. Card machine pairing with Square |
| Multi-tenant platform admin (the Console, #12, D46) | MVP | Core | Create tenants, connect Square, devices. Done: Console address and sign-in; businesses list; add a business (brand, location, default statuses, reasons, VAT) with a 7-day owner invite link; status (a label for now) and notes; support access (Open admin from the Console: one-time 60-second link, banner, visits end on Leave or after 4 hours, nothing recorded); health board (every business worst first: ordering, devices as on Today, Square, problems in 24 h, last order; scheduled job last run) and a problems log (failures that used to go only to the Worker log, plus crashed requests and failed cron jobs, kept 30 days). Step 1 of #12 done. AI settings (D50): default model per task on the Console's AI page; per business AI on or off, each feature on or off, and a model override. Platform settings (D51): a notice to every business (admin and kitchen display, optional start and end) and what new businesses start with (statuses, reasons, VAT rates, business-wide settings), copied when a business is added |

## New
| Feature | Phase | Where | Notes |
|---|---|---|---|
| Live KDS over WebSockets | MVP | Core | Built; replaces the legacy polling |
| KDS as a paired device | MVP | Core | Built (D43): paired by code like a kiosk, no sign-in; rules for cancel, refund and free (refunds can need an owner's or manager's PIN); optional screen PIN with Lock screen |
| Live menu updates | MVP | Core | Built (D21) |
| Ingredient stock with recipes | MVP | Core | Built (D22). Legacy only had per-product counters |
| Short daily order numbers | MVP | Core | Built. Legacy used long post ids |
| VAT per item, optional per business | MVP | Core | The audited client doesn't charge VAT; others may |
| Discounts / coupons | Later | Core | Off in the legacy site |
| QR ordering from customers' phones | Later | Core | Apple Pay / Google Pay / card via Square Web Payments; live order page. Legacy online ordering was barely used |
| Email receipts + printable receipt | Later | Core | |
| Order time slots | Later | Plugin `time-slots` | Legacy plugin existed but was inactive: slot length, orders per slot, days ahead |
| Order tracker | Later | Plugin `order-tracker` | Customer status page updated live |
| Platform fees (`app_fee_money`) per channel | Later | Plugin `billing` | |
| Monthly minimum top-up invoice | Later | Plugin `billing` | Cron + Square Invoices |
| AI menu image enhancement | Built (items) | Core, `src/modules/ai/` (D50, D52) | Optional paid add-on: tidy up product photos (lighting, background, crop) so they look appealing and match the kiosk's style. Staff approve each result before it replaces the original. Charged separately from platform fees, only for businesses that opt in. Built (#11): "Enhance photo" on the item page and "Enhance all photos", with a photo check first, finishing in the browser, use or keep, restore the original; on or off and the model (one of four) per business in the Console (#12). Design and tests in `docs/ai-photos.md`. Not yet: option photos, the warm style, allowances and billing (#5) |
| Printer setup tool | Later | Dev script | A laptop tool (`npm run printer-setup`) that finds Star printers on the local network, sets their CloudPRNT address and prints a test slip. Browsers can't search the local network, so it runs as a Node script. Needs Star's discovery and configuration docs checked first |
| Claim printers by code | Later | Core | Every printer is set up with one shared Hatch address; a printer no business has claimed prints a slip with a claim code, and staff accept it on their KDS (like kiosks, D32). Lets printers be prepared before knowing which client gets them |
