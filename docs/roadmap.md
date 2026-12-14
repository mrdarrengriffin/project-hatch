# Roadmap

## Phase 0: Foundations
- Verify the open questions in `CLAUDE.md` (Astro 7 + Cloudflare adapter custom entry, Square app fees in the
  UK, Apple Pay domains, email).
- Audit the legacy site backup; finalise `docs/features.md`.
- Scaffold: Astro 7 + Cloudflare adapter, D1 + Drizzle schema, tenants, auth and roles, deploy pipeline.

**Progress (2026-12-14):** Astro 7 open question answered (D13); devcontainer; scaffold with D1 + Drizzle
schema (tenants, menu, option groups, statuses, orders, daily counters), tenant from subdomain, demo seed. Auth and
roles, deploy pipeline still to do.

## Now: staff sign-in (half built)
Done: `users` and `login_failures` tables (migration `0001_users`), PBKDF2 hashing in
`src/server/auth/password.ts` with tests. Agreed plan for the rest (D19), no new dependencies:
1. `src/server/auth/auth.ts`: `normaliseEmail`; `authenticate(db, tenant, email, password)` that refuses after
   10 failures for that email in 15 minutes, verifies against `decoyHash()` when the email is unknown, records
   failures, clears them and sets `last_login_at` on success. A tenant's own users can sign in on its subdomain;
   `platform` users (tenant_id null) on any.
2. Sessions: `App.SessionData = { userId }`; `session.regenerate()` on sign-in, `destroy()` on sign-out.
   Session TTL and cookie max-age about 14 days so truck tablets stay signed in. Add `SESSION: bindings.kv()`
   to `cloudflare.config.ts` so `env.SESSION` is typed (the adapter already provisions it).
3. Middleware loads the user (must not be disabled, must belong to this tenant or be `platform`) into
   `locals.user`, then guards by path: `/kds`, `/api/kds/*`, `/_actions/kds.*` → owner/staff/platform;
   `/admin` → owner/platform. Pages redirect to `/login?next=…` (same-site paths only); APIs return 401.
   Actions also check the role in their handler.
4. Pages: `/login` (POST handled in the page; Astro's origin check covers CSRF), `/logout` (POST),
   `/setup` to create the first owner **only in dev and only while the tenant has no users** (production
   onboarding will be done by a platform admin), `/admin` placeholder with who is signed in.
5. KDS WebSocket: it bypasses Astro, so the KDS page first calls `GET /api/kds/ticket` (signed-in only), which
   stores a random one-time ticket in KV for 60 s; `src/worker.ts` checks and deletes it before connecting.
6. Cron also deletes `login_failures` older than a day. Tests for `authenticate` and the guard rules.
Then: menu admin (products, option groups, photos to R2, sold out), staff management.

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
