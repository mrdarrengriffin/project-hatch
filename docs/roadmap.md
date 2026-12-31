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
  Looks and framings built 2026-12-23 (#15, D81). Not yet: option photos, billing.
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

## Now: before production

The audit's fixes, #46–#51, were built and accepted by the owner (2026-12-22); end-to-end tests will cover them later.
Left: **before the first production deploy** (#52; D73): live payments, sign-in throttling and `SECURITY.md` built;
passkeys built (D77; not yet accepted); the migration squash left.

**Security review** (2026-12-23, D74, D75): what a stranger, a business's own staff or a stolen tablet could do. Its fixes
are built. Passkeys for business owners, their staff and the Console are built (#52, D77). Customers' names come off orders after 30 days (D76). Every
month, and before each release: an AI security review; before the first real customer: an outside tester.

## Next
One feature at a time, in this order (agreed 2026-12-18). New ideas join the end of the list. Each issue holds the plan and where it stands.
Its label on GitHub says which pile it's in: `in progress`, `needs testing` (built, not accepted yet), `next` (the list below), `later`, `before launch`, or `idea` (only to talk about).
1. **Admin tidy-up** (#38): quick fixes from the owner's walk through first (2026-12-29), then the rest as it comes up.
2. **Opening hours and locations** (#70, D94): one page for the week and closed days, and where you're trading now. Built 2026-12-29, for the owner to try.
3. **Today** (#71, D94): a bar showing the day and how far through it you are, and clearer pausing. Built 2026-12-29, for the owner to try.
4. **Devices** (#72): one guided way to add a card machine or printer, whichever the make; Preview, with test orders. Lab first.
5. **Staff take an order** (#74): from the kitchen display and the admin, for customers who don't use the kiosk or a phone. Lab first.
6. **Stock, items and extras** (#73): count whole items or shared things, and simpler editing. Lab first.
7. **Phone ordering: pay online** (#39): Apple Pay, Google Pay and card on the phone. The research (#24, `docs/research/payments.md`) suggests starting with Square's hosted payment page. **On hold** (owner, 2026-12-22); the plan is on the issue.
8. **Phone ordering: languages and "Dietary needs?"** (#40, D78): built 2026-12-23, for the owner to try. Left: a
    native speaker's check of the translations before real customers rely on them.
9. **Test site on Cloudflare** (#43, D67): demo businesses on a test domain, simulated payments. Started early at the owner's request (2026-12-21): deployed with one demo business (`docs/deploy.md`). Open to tablets, printers and customers since 2026-12-23 (only the Console and the dev machine's addresses keep Cloudflare Access). Left: try a real printer and a kiosk tablet on it.
10. **Receipt preview** (#53, D79): built 2026-12-23, for the owner to try. Left: compare it with a real print.
11. **Device status live, and notifications** (#45, D80, D82): built 2026-12-23 (admin log, kitchen display cards and
    list, sounds, device bar), for the owner to try.
12. **AI photos: looks, framings and what it's served in** (#15, D81, D87): built 2026-12-23, for the owner to try. Left: photos for options, and
    choosing what a dish is served in (a plate, a takeaway box, an open pizza box).
13. **Kiosk and kitchen display in one browser** (#56, D84): built 2026-12-23, for the owner to try. Later: a side-by-side
    demo page.
14. **Demos for prospects** (#57): the `prospect-demo` skill turns a business's website into a demo with its own menu, and two
    reports. Built 2026-12-23, for the owner to try. Left: readers for more ordering systems, demos on the test site.
15. **Order time slots** (#58, D85): phone customers choose when to collect, limited by how much food each slot can take.
    Spec in `docs/time-slots.md`; designs chosen in the lab, building started 2026-12-23 (today's orders and later days (D92, 2026-12-29) are built; to be tried by the owner). Next is paying online (#39).
16. **Order tracker** (#59): follow an order, cancel in time, a collection reminder. The page, cancelling and the reminders are built, by calendar (D89) and notification (D90). Notifications are off until given in the Console (D91), and need testing on real phones first; not needed for day one.
17. **Suggest extras before paying** (#60): "Add a drink?" when the order has none, on the kiosk and phone. Lab first.
18. **Analytics** (#61): what's popular and how it's changing, for owners and the Console, perhaps with an AI summary. Lab first.
19. **Device frames** (#62): the screens shown on a kiosk, phone and tablet, for promotion and demos.
20. **A website** (#63): features, pricing, getting in touch. Needs a name (#35) and pricing (#23) first.
21. **Credits** (#64): let a business off Hatch's fees for a while, set in the Console.
22. **Staff feedback** (#65): ask how service went after closing, and a feedback button at any time. Lab first.
23. **Flatpay** (#77): research whether its card machines can connect to Hatch, and if it suits trucks.

(Items 1 to 6 come from the owner's walk through the admin and go before paying online: agreed 2026-12-29.)
(#40, then #53, #45, #15: order agreed with the owner 2026-12-23.)

Open question: how Hatch charges businesses (#23), helped by the research on UK payment options (#24, done 2026-12-22: `docs/research/payments.md`, section 5).

Accepted by the owner 2026-12-22, to be covered by end-to-end tests later: #33, #34, #36, #37, #41, #46–#51. Left over from #41: a request id on error pages, and reading Workers Logs from the Console after the first deploy.

Later: a price for each feature on invoices (#75, parked by the owner 2026-12-29), prices per location (#44, one item with a different price where the truck is; parked by the owner 2026-12-23), public demo (#21) and self-service sign-up (#22), both moved out of Next 2026-12-19; legacy importer (#9, until the first trucks move across), several printers (#6, once there's a second printer to test with), Square sandbox e2e (#7), email (owner invites, problem alerts, receipts; open question 4 in architecture.md).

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
