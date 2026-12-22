# Roadmap

Feature-by-feature status is in `docs/features.md`; the reasons behind each part are in `docs/decisions.md`.

## Where things stand (2026-12-18)
- **Working locally:** one brand per business for now (D35; the model supports several); catalogue (items, sizes,
  modifier lists, menus); kiosk (card, cash; kiosks and the KDS pair by a code, D43); live KDS (open/pause/close,
  cash pinned, void/refund/comp; redesigned, D47); admin (orders, catalogue, stock per truck, settings, end-of-day and
  sales reports, staff and access with role permissions); receipt printing (Star CloudPRNT, D33).
- **Payments:** Square end to end (Connect Square live or test mode, card machines, Terminal payments, refunds,
  D34-D38), behind the payment provider interface (D49). Settings → Payments connects one or more card providers and
  chooses which takes card payments.
- **Console** (platform admin, D46, #12): businesses, owner invites, support access, health board and problems log,
  AI settings (D50), platform settings (D51) and AI usage and costs are done. Basics complete.
- **AI menu photos** (#11, D52): merged. Enhance photo and Enhance all photos for items; staff approve each result.
  Not yet: option photos, the warm style, billing.
- **Checks:** unit tests (`npm test`) and `npx tsc --noEmit`; the Playwright e2e suite is paused.

## Done
- **Redesign (2026-12-14):** one module per domain (D24-D26) and the new data model (D27), with the kiosk, KDS and
  admin rebuilt onto it.
- **2026-12-15 to 12-17:** reports (D30), devices and pairing (D32, D40-D43), CloudPRNT printing (D33), Square
  (D34-D38), staff and access (D43), the last settings pages, test mode (D44).
- **2026-12-17 to 12-18:** the Console (D46, D50, D51), payment providers (D49), AI menu photos (D52), printer
  providers (#14), the short test print (#13).
- **2026-12-19:** the standalone card machine (any card machine; card due like cash) and no Square names left in core
  (#10, D49); pay at the window (#1, D53); pause, close and busy from the admin (#8, D54); optional features given per business in the Console (#5, D58); estimated waiting time and busy badge on the kiosk (#16 with #27, D59); "Dietary needs?" on the kiosk (#17); kiosk languages (#18, D60); sales and dish labels, with a Deals section (#19, D61); a smaller, muted "from" before prices (#20); billing in the admin without online paying (#26, D62); the admin redesign: its own look with Day/Night, and Today, Items, an item and Settings rebuilt (#28, D63); QR ordering from phones, paying at the window (#29, D64); the KDS without a ready step or Ready strip, like the old system (#31); AI translation suggestions on the Translations page (#32, D65).

## Now: audit fixes (#25)
Taken on at the owner's request (2026-12-22), before #38, which waits for a second audit. Split by group, in this order;
#25 is the index. Built 2026-12-22 (each waits for the owner to try it; the latest aren't on the test site yet):
1. **Dietary filter can show unsafe food as safe** (#46, B1). Built.
2. **Phone ordering and translations** before they go to a real business (#47, B2, B3; D70). Built.
3. **Small certain fixes** (#48): D1's 100-parameter limit, KDS beep, one live session, logs redaction, security, CI. Built.
4. **Money correctness, tests first** (#49): refunds recorded first, reports built from money (D71), invoices (D62). Built.
5. **Business day and waiting time** (#50, A4, B4; D72). Built.
6. **Stuck and late print jobs** (#51, A10). Built.
7. **Before the first production deploy** (#52; D73): live payments, sign-in throttling and `SECURITY.md` built; passkeys (plan on #52) and the migration squash left.

## Next
One feature at a time, in this order (agreed 2026-12-18). New ideas join the end of the list. Each issue holds the plan and where it stands.
1. **Problems, logs and Report an issue** (#41, with #42): first pass built (logger and Console → Logs, grouped problems with Dealt with, Report an issue from the admin and kitchen display); waiting for the owner to try it. Left: request id on error pages, reading Workers Logs from the Console after the first deploy.
2. **Compact item sheet** (#33): one narrow card for dishes with nothing to choose (lab option 1). Built; waiting for the owner to try it.
3. **Icons for sizes and extras** (#34): Hatch's own drawn icons (41, the flat style from two lab rounds) on sizes and extras, picked in the admin with a suggestion from the name, crossed out for "No …". Built; waiting for the owner to try it.
4. **Admin search** (#36): one box that finds any page, item, order or setting (lab: box at the top of the sidebar, results in a centred box). An optional feature the Console gives (D58). Built; waiting for the owner to try it.
5. **Items: act on several, sold out per brand** (#37): tick items to mark sold out, move or put on sale; a sold-out switch per row and on the item page; a Sold out tab (lab option C, without brands: one business is one brand, D35). Built; waiting for the owner to try it.
6. **Admin tidy-up** (#38): the parts of the admin that don't make sense yet, collected as they come up.
7. **Phone ordering: pay online** (#39): Apple Pay, Google Pay and card on the phone; waits for #24.
8. **Phone ordering: languages and "Dietary needs?"** (#40): the kiosk's languages and dietary filter on the phone.
9. **Test site on Cloudflare** (#43, D67): demo businesses on a test domain, simulated payments. Started early at the owner's request (2026-12-21): deployed with one demo business (`docs/deploy.md`). Left: its own domain without Cloudflare Access (the owner will get one), then the printer and kiosk tablets on it.
10. **Prices per location** (#44): one item with a different price where the truck is, instead of a copy per location;
    the legacy importer then merges such products.
11. **AI photos: scenes, warm style, option photos** (#15): choose a scene when enhancing (studio, oak table, dark
    slate, at the truck…), the warm style, photos for options; lab the scenes first.
12. **Device status live, and notifications** (#45): device status updates by itself in the admin and on the KDS;
    one set of notifications shown as a log in the admin and as alerts on the KDS during service.
13. **Receipt preview** (#53): see a receipt exactly as it prints, at the paper's real width, in the receipt
    settings and on an order; lab the look first.

Open question: how Hatch charges businesses (#23), helped by research comparing UK card providers (#24, a brief for another researcher).

Later: public demo (#21) and self-service sign-up (#22), both moved out of Next 2026-12-19; legacy importer (#9, until the first trucks move across), several printers (#6, once there's a second printer to test with), design system (#4), loyalty (#3), Square sandbox e2e (#7), email (owner invites, problem alerts, receipts; open question 4 in architecture.md).

## Phase 2: Migrate clients
- Import each client's catalogue and settings; run Hatch alongside the legacy system for a service or two, then
  switch over and retire the WordPress site.

## Phase 3: QR ordering and billing
- QR ordering with Apple Pay / Google Pay / card, order number page, receipts.
- Platform fees and the monthly minimum; how charging works is open (#23).

## What's slow
The code moves quickly. The slow parts are outside it: Square sandbox testing and any app/fee approvals, testing
with real card machines and printers, Apple Pay domain verification, and fitting migrations around the trucks'
trading schedules.
