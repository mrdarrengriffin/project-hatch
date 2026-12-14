# Roadmap

## Phase 0: Foundations
- Verify the open questions in `CLAUDE.md` (Astro 7 + Cloudflare adapter custom entry, Square app fees in the
  UK, Apple Pay domains, email).
- Audit the legacy site backup; finalise `docs/features.md`.
- Scaffold: Astro 7 + Cloudflare adapter, D1 + Drizzle schema, tenants, auth and roles, deploy pipeline.

**Progress (2026-12-14):** Astro 7 open question answered (D13); devcontainer; scaffold with D1 + Drizzle
schema (tenants, menu, extras, statuses, orders, daily counters), tenant from subdomain, demo seed. Auth and
roles, deploy pipeline still to do.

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
