# Roadmap

## Phase 0: Foundations
- Verify the open questions in `CLAUDE.md` (Astro 7 + Cloudflare adapter custom entry, Square app fees in the
  UK, Apple Pay domains, email).
- Audit the legacy site backup; finalise `docs/features.md`.
- Scaffold: Astro 7 + Cloudflare adapter, D1 + Drizzle schema, tenants, auth and roles, deploy pipeline.

**Progress (2026-12-14):** Astro 7 open question answered (D13); devcontainer; scaffold with D1 + Drizzle
schema (tenants, menu, option groups, statuses, orders, daily counters), tenant from subdomain, demo seed. Auth and
roles, deploy pipeline still to do.

## Done: staff sign-in (2026-12-14)
Implemented as D19: `src/server/auth/` (hashing, `authenticate` with per-email lockout and decoy hash, session
user loading, path guard), middleware guarding `/kds`, `/api/kds/*`, `/_actions/kds.*` (staff) and `/admin`
(owners), `/login`, `/logout` (POST), dev-only `/setup` for the first owner, one-time KV tickets for the KDS
WebSocket, cron purge of old failures. Tested: unit tests for guards and hashing; in the browser, setup →
admin → live KDS; lockout after 10 failures, cross-site POST refused, tickets single-use.
Not yet: staff management page, platform-admin onboarding of new trucks, password reset, per-IP limits.

## Done: menu admin (2026-12-14)
Implemented as D20: owner pages `/admin/menu` (categories and products, reordered with ↑/↓),
`/admin/menu/products/<id|new>` (price, description, allergens, tags, badge, sold out, photo, linked option
groups in order) and `/admin/menu/groups[/<id>]` (min/max, photo tiles, options with price, pre-selected,
sold out, photo). Photos go to R2 (`MEDIA`), shrunk in the browser first, served from `/media/<file>`, shown
on kiosk tiles and option photo tiles. Staff get `/kds/stock`, linked from the KDS, to switch products and
options sold out. Tested: unit tests for validation, prices, ordering, group rules, image sniffing and keys,
guards.
Not yet: option-level allergens, bulk import (Phase 2).

## Done: live menu updates (2026-12-14)
Implemented as D21: every menu or stock write broadcasts `menu.changed` through the truck's Durable Object.
Kiosks listen on a public socket (`/api/menu/ws`) and redraw tiles, categories and an open product sheet
in place (names, descriptions, prices, photos, options, allergens, sold out), keeping the basket, repricing it,
and dropping lines checkout would now refuse (with a notice). `/kds/stock`
redraws its lists; admin pages reload, or show a banner if the owner is typing. Order events still go to
signed-in KDS sockets only. Tested in the browser with kiosk, stock, KDS and admin open together.

## Done: ingredient stock (2026-12-14)
Implemented as D22: `stock_items`, `product_stock` and `option_stock` (negative for removals), pure usage and
availability functions in `src/server/stock/stock.ts`, automatic sold out in the menu, a basket-wide stock check
in `priceBasket`, stock taken from the order's snapshot in `markOrderPaid` (one batch, may go negative), a
`stock.low` warning on the KDS, `/admin/stock`, recipe editing on product and option-group pages, and counts on
`/kds/stock`. Demo seed: patties, buns, cheese slices and cans. Tested: unit tests (including the user's
50 → 40 → 30 example and two lines sharing the last patties); in the browser, the same example end to end,
automatic sold out live on the kiosk, a low-stock warning on the KDS, snapshot use after a recipe edit,
nothing taken for a declined payment, and a stale counts form not overwriting sales.
Not yet: restock on refund or cancel (an owner choice on that action, when refunds land), stock reports.

## Now: staff management
Owner page to add, disable and reset staff accounts.

## Phase 1: MVP parity
**Progress (2026-12-14):** first vertical slice: kiosk menu/extras/basket → server-side pricing → pending order →
simulated card machine → order paid with daily number → live KDS via `TruckHub` Durable Object, tap to
advance status. Cron expires stale pending orders.

- Admin (products, extras, discounts, statuses, devices, staff), kiosk, Square Terminal, KDS (Durable Object),
  CloudPRNT, reports, online/web ordering. Everything marked MVP in `docs/features.md`.
- Test on real hardware: card machine, printer, tablets on 4G in a truck.

## Phase 2: Migrate clients
- Import each client's products and settings from WooCommerce.
- Run Hatch alongside the legacy system for a service or two, then switch over and retire the WordPress site.

## Phase 3: QR ordering and billing
- QR ordering with Apple Pay / Google Pay / card, order number page, receipts.
- Platform fees via `app_fee_money` and the monthly minimum invoice.

## What's slow
The code moves quickly. The slow parts are outside it: Square sandbox testing and any app/fee approvals, testing
with real card machines and printers, Apple Pay domain verification, and fitting migrations around the trucks'
trading schedules.
