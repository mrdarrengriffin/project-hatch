# Features

**MVP** = needed for parity with the legacy WordPress/WooCommerce system so clients can move across.
**Later** = new, after migration.
**Core / Optional:** everything is built into core (D55). "Optional" features are given to a business in the Console
and switched on by its owner (#5).

The parity list comes from the audit of a live client site: `docs/legacy-audit.md`. Status notes refer to the
current code.

## Parity with the legacy system
| Feature | Phase | Where | Notes |
|---|---|---|---|
| Kiosk ordering on a tablet | MVP | Core | Built on the new model: brand menus, sizes, modifiers, basket, card (Square Terminal; a simulator for development), cash, staff comps |
| Kiosk splash screen, inactivity reset, return after order | MVP | Core | Built, from kiosk settings, with the business's logo (D88) |
| Kiosk design (lab round 4) | MVP | Core | Built: categories across the top, Popular first, two-up rows with allergen tags, basket with photos and +/-, item sheet (a compact card for dishes with nothing to choose, #33; drawn icons on sizes and extras, #34), full-screen paying and order number. Day or night colours (setting: day, night, or automatic between two times; customers can switch). Welcome, paused and closed screens: the truck, how ordering works and a start button beside a Popular dish photo. "Dietary needs?" (#17): vegetarian or vegan, and any of the 14 allergens; dishes and extras that don't suit are dimmed and say why (dishes by their tags, extras by a "Suitable for" setting that starts as not set; allergens overrule both). A dish also counts its default extras and what every option of a required list has; one whose allergens staff haven't ticked as checked shows "Ask us" to a customer avoiding allergens (#46, D68). Kiosk languages (#18, D60): Polish, Spanish, French for the kiosk's words and allergens, the owner's menu translations, an optional feature |
| Estimated waiting time and busy badge on the kiosk | Later | Core | Built (D59, #16): starting time plus a little per order waiting (staff's numbers or learned nightly); a green, amber or red badge with an editable headline and the wait, on the kiosk and the phone page; live |
| Kiosk pause ("catching up") and busy status | MVP | Core | Built: pause/resume/close from the KDS (D28) and the admin's Today (D54); the Busy switch was removed (D93) |
| Quick add vs customise per product | MVP | Core | Built |
| Items, sizes, categories, pricing | MVP | Core | Built: items with sizes (variations), VAT rate per size. Several at once (#37): tick items to mark sold out or back on, move to a category, put on sale (% off, £ off or a new price, optional end) or take off sale; a sold-out switch on each row and on the item page, and a Sold out tab |
| Modifier lists as a reusable library | MVP | Core | Built, with per-item price / default / hidden overrides and per-item min/max |
| Allergens, dietary tags, badges | MVP | Core | Built, including allergens on modifiers, combined live on the kiosk and copied onto order lines |
| Sales (sale price per size, optional end) and a Deals section on the kiosk | MVP | Core | Built (D61, #19): Sale and New flags, the old price struck through, "Save £1.50 · ends 3pm"; dietary labels as words under the description |
| Cost of goods and margin | MVP | Core | Built: cost per size or from the recipe, copied onto order lines; margin shown in the item editor and in reports |
| Several brands / Square accounts per business | MVP | Core | Not for now (D35, confirmed 2026-12-22): one business is one brand with one list of items; the data keeps the brand so it can come back later |
| Locations (pitches), opening hours, closures | MVP | Core | Weekly hours (several openings a day) and closed days on one page, changing place while open (D94), current location, products per location; prices per location to do (#44) |
| Square Terminal payments | MVP | Core | Device pairing, checkout, webhook result; optional tipping |
| Square test mode | MVP | Core | Built (D44): a TEST MODE strip on kiosk, KDS and admin; orders taken in test mode are marked and left out of reports and takings |
| Cash payments | MVP | Core | Built: to the kitchen at once, pinned on the KDS until collected |
| Pay at the window | MVP | Core | Built (D53, #1): when cash is taken or the kiosk's card machine is down, the order goes to the kitchen as due; staff tap Card (taken on another device) or Cash; card on another device reported separately |
| Custom order statuses | MVP | Core | Built: per account, with alerting / closed flags; managed under Settings → Order statuses; set from the KDS or the admin order page |
| Kitchen display (KDS) | MVP | Core | Built, redesigned (D31) and restyled (D47: card tickets, Public Sans, neutral greys in day or night, header in the status colour, "Late" in words, short extras; no ready step, as on the legacy KDS, #31): legacy-style ticket with live timer and compact mode, T2 bar, tabs by order type or status, notifications (low stock, failed payments; device trouble pops up for a few seconds and stays in the bell’s list, #45, D80), recorded sounds and a device bar along the bottom (D82), ticket menu for status / void / comp |
| Void / refund / comp with preset reasons | MVP | Core | Built: void, refund and comp on the KDS and in the admin, with restock choice. Staff meals are cash orders refunded as "Staff meal" (D32). Reasons managed under Settings → Reasons (cancel, refund, free, waste) |
| Star CloudPRNT receipt printing | MVP | Core | Auto-print toggle, reprint from KDS, clear queue; preview in the receipt settings and on an order (#53, D79) |
| End-of-day report | MVP | Core | Built on screen and printable from the browser, per trading session with float and counted cash (D30). Receipt-printer version comes with CloudPRNT |
| Itemised sales reports | MVP | Core | Built: any date range per brand, items with cost and margin, CSV export, printable. Per-location filter to do |
| Order history in admin | MVP | Core | Built: filters, detail, timeline |
| Staff sign-in and roles | MVP | Core | Built (D19, D43): owner, manager, staff; Settings → Staff and access adds people, changes roles, sets passwords and PINs, stops sign-ins, and chooses what managers and staff can do (seven permissions). Everyone can add passkeys on Your account and turn their password off (#52, D77) |
| Receipt printing (Star CloudPRNT) | MVP | Core provider | Built (D33): printers join through the KDS with a printed code; auto-print new orders, reprint, test print, paper-out alerts. Behind a printer provider interface (#14), so other makes can be added. Receipt editor, logos and kitchen/customer copies to do |
| Kiosk devices | MVP | Core | Built (D32, D43): staff open a 6-digit pairing code in the admin or on the KDS and type it on the tablet (/pair); or open a kiosk and a kitchen display side by side in one browser from Devices, no code (D84); rename, offline, remove, last seen. Card machines: pair a Square one, or add a standalone one (any card machine; staff tap Card paid, D49) |
| Multi-tenant platform admin (the Console, #12, D46) | MVP | Core | Built: its own address and sign-in; businesses (add one with a 7-day owner invite link, status label, notes); support access (D46); health board and problems log; AI settings (D50); platform settings: a notice to every business and what new businesses start with (D51); AI usage and costs by month, business, feature and model. Billing built (#26, D62); plans to do |

## New
| Feature | Phase | Where | Notes |
|---|---|---|---|
| Live KDS over WebSockets | MVP | Core | Built; replaces the legacy polling |
| KDS as a paired device | MVP | Core | Built (D43): paired by code like a kiosk, no sign-in; rules for cancel, refund and free (giving money back can need an owner's or manager's PIN, D75); optional screen PIN with Lock screen |
| Live menu updates | MVP | Core | Built (D21) |
| Optional features given per business | MVP | Core | Built (D58, #5): the Console gives stock tracking and AI per business, optionally until a date; new businesses start with the chosen ones |
| Ingredient stock with recipes | MVP | Optional (D58) | Built (D22); given per business in the Console. Legacy only had per-product counters |
| Short daily order numbers | MVP | Core | Built. Legacy used long post ids |
| VAT per item, optional per business | MVP | Core | The audited client doesn't charge VAT; others may |
| Discounts / coupons | Later | Core | Off in the legacy site |
| QR ordering from customers' phones | Done (pay at the window) | Core (optional feature) | #29, D64: QR poster, phone menu, live order page; paid at the window. The kiosk's "Dietary needs?" and languages, remembered on the phone (#40, D78). Paying online (#39) is on hold (owner, 2026-12-22; research: `docs/research/payments.md`). Legacy online ordering was barely used |
| Email receipts + printable receipt | Later | Core | |
| Order time slots | Next | Optional | #58, D85: spec in `docs/time-slots.md`. Being built: settings, the customer's side and the kitchen's (upcoming orders, starting, moving, closing times, from the admin too) done; the time on receipts, the order list and reports; later days too (D92). Next, paying online (#39). Limited by food per slot, or by orders. Legacy plugin (inactive) had slot length, orders per slot, days ahead |
| Order tracker | In progress | Optional | #59: built: cancelling, back to it from the menu, a reminder by calendar (D89). Notifications (D90: a reminder, time changed, ready) are their own feature in the Console, off by default (D91). **Needs testing** on real phones |
| Suggest extras before paying | Later | Core | Idea (#60): the owner's rules, e.g. suggest a drink when the order has none; kiosk and phone |
| Billing: platform fee and monthly invoices (#26) | MVP | Core (off until switched on per business) | Built (D62): a share of takings, optional monthly minimum, VAT, invoices issued on the 1st, Billing in the admin, marked paid in the Console. Paying online, overdue warnings and per-channel rates wait for #23 |
| AI menu photos | Later | Core, `src/modules/ai/` (D50, D52) | Optional paid add-on that tidies product photos; staff approve each result. Built for items (#11): Enhance photo and Enhance all photos, set per business in the Console. Shown in a box or on a plate, by category or dish (D87). Looks and framings (#15, D81): eight backgrounds and four framings, one choice for the whole menu or just one dish, with example photos. Each dish keeps one AI photo beside its own, and staff switch between them (D83). Not yet: option photos, billing (#5). See `docs/ai-photos.md` |
| AI translation suggestions | Later | Core, `src/modules/ai/translate/` (D65) | Built: on the Translations page, AI suggests the blank translations per language; the owner checks and saves (#32) |
| Printer setup tool | Later | Dev script | A laptop tool (`npm run printer-setup`) that finds Star printers on the local network, sets their CloudPRNT address and prints a test slip. Browsers can't search the local network, so it runs as a Node script. Needs Star's discovery and configuration docs checked first |
| Claim printers by code | Later | Core | Every printer is set up with one shared Hatch address; a printer no business has claimed prints a slip with a claim code, and staff accept it on their KDS (like kiosks, D32). Lets printers be prepared before knowing which client gets them |
| Admin search | MVP | Optional (D58) | Built (#36): Search at the top of the sidebar (and `/`, Ctrl/⌘ K; a Search tab on phones) finds things to do, items, extras, orders by number, settings by name or help text, and pages; an item can be marked sold out from the results when the business has one brand |
| Logs and traces | MVP | Core, `src/server/log.ts`, `src/modules/logs/` (D66) | First pass: a logger for the code, Workers Logs and traces once deployed, kept warnings and errors and on-demand detailed logging in Console → Logs with a live view; problems grouped into faults and notices with Dealt with; Report an issue from the admin and kitchen display into Console → Reported issues (#41) |
