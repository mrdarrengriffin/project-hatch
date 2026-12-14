# Hatch

Hatch is a multi-tenant ordering platform for food trucks: self-service kiosk, card machine payments, QR ordering
from customers' phones, a live kitchen display (KDS), receipt printing, and an admin for products, discounts,
orders and reports.

It replaces a legacy system built in 2020-22 on WordPress + WooCommerce (a set of custom plugins, themes and a Vue
kitchen display, one WordPress site per client). Trucks still run that system daily. Hatch must reach feature
parity, then clients move across. Status: **planning / docs only; the app is not scaffolded yet.**

This file is the entry point for any new session. Read it, then only the `docs/` file the task needs.

## Hard constraints
- **TypeScript everywhere.** Strict mode.
- **Astro 7, native.** Pages and UI are `.astro` components. Browser behaviour = `<script>` tags in TypeScript
  (bundled by Astro, run once per page) and, where a component appears many times, custom elements (web
  components). **No React, Vue, Svelte, Solid, Preact or any other UI framework, and no islands.**
- **Cloudflare only** for hosting and infrastructure (Workers, D1, KV, R2, Durable Objects, Cron Triggers).
  **Square** for all payments. No other platforms unless a decision in `docs/decisions.md` adds one.
- **Minimal dependencies.**
  - Runtime: `astro`, `@astrojs/cloudflare`, `drizzle-orm`.
  - Dev: `wrangler`, `drizzle-kit`, `vitest`, `playwright`.
  - Anything else needs a written reason in `docs/decisions.md`. Prefer the platform: `fetch`, Web Crypto,
    `astro/zod`, `localStorage`. Call vendor REST APIs with `fetch`, not their SDKs.

## Stack
| Concern | Choice |
|---|---|
| App (kiosk, KDS, admin, QR ordering) | Astro 7 SSR on Cloudflare Workers (`@astrojs/cloudflare`) |
| Server logic | Astro Actions (forms, checkout, status changes) + API routes (webhooks, printer, exports) |
| Database | D1 (SQLite), one database, every row scoped by `tenant_id`; Drizzle for typed queries + migrations |
| Validation | Zod via `astro/zod` |
| Auth | Astro sessions (KV driver); passwords hashed with Web Crypto (PBKDF2). No auth library |
| Basket | Plain TypeScript + `localStorage` (nanostores only if it earns its place) |
| Live KDS | Durable Object per truck holding WebSockets (Hibernation API) |
| Card machine | Square Terminal API via `fetch`; results by webhook |
| QR / web payments | Square Web Payments SDK (Apple Pay, Google Pay, card), loaded from Square's CDN, not npm |
| Receipt printer | Star CloudPRNT: printer polls an API route; jobs rendered as Star Document Markup |
| Images | R2 |
| Scheduled jobs | Cron Triggers |
| Customer email receipts | Cloudflare email sending if available, else Resend via `fetch` (open question) |
| PDFs | None: printable HTML pages (receipts, reports); the browser saves to PDF |
| Plugins | Build-time, in `src/plugins/<id>/`, listed in `hatch.config.ts`, enabled per tenant (`tenant_plugins`) |
| Platform fees | `billing` plugin (off by default): Square `app_fee_money` per payment + monthly minimum top-up invoice |
| Tests | Vitest (pricing, discounts, fees), Playwright (kiosk → payment → KDS → print) |

## Repo layout (planned)
```
src/pages/kiosk/     customer-facing kiosk (tablet, full screen)
src/pages/kds/       kitchen display
src/pages/admin/     tenant admin: products, discounts, orders, statuses, devices, staff, reports
src/pages/order/     QR ordering on customers' phones + order status / receipt page
src/pages/api/       webhooks (Square), CloudPRNT, exports
src/server/pricing/  basket pricing, extras, discounts (pure functions, unit tested)
src/server/square/   Terminal, payments, refunds, OAuth, webhook verification
src/server/cloudprnt/ printer poll protocol + receipt markup
src/server/plugins/  plugin API (api.ts) + registry (registry.ts)
src/plugins/<id>/    plugins: order-tracker, time-slots, billing, ...
src/db/              Drizzle schema + migrations
src/worker.ts        custom Worker entry: exports the KDS Durable Object + cron handler
hatch.config.ts      which plugins are compiled into the build
docs/                architecture, decisions, features, roadmap, plugins, hosting model
LICENSE              AGPL-3.0
```
One repo, one deploy (a single Worker).

## Domain conventions
- **Money is integer pence** (`amount_pence`). Never floats. Rates as integer basis points (hundredths of a percent).
- **Every tenant-owned row has `tenant_id`**; every query filters by it. Tenant comes from the subdomain
  (`<truck>.<domain>`) or the logged-in user, never from client input.
- **Orders snapshot at payment time:** the order row keeps a JSON copy of lines, extras, prices, discounts and
  taxes as paid, so later product edits never change history. Query everything else relationally.
- **Order numbers:** short, per truck, reset daily (e.g. 1-999), allocated atomically when the order is saved.
- **Order statuses are per-tenant data** (name, colour, sort, shown on KDS / customer page), not an enum.
- **Payment state comes from Square webhooks** (signature verified with Web Crypto), never from the browser.
- Times stored UTC; displayed Europe/London.
- No secrets in the repo: `wrangler secret` / `.dev.vars` (untracked).

## Plugins (detail in `docs/plugins.md`)
- Core = menu, basket, payments, orders, KDS, printing, admin, reports. Truck-specific features are plugins.
- Plugins are compiled in (Workers can't load code at runtime): `src/plugins/<id>/index.ts` exports
  `definePlugin({...})`; `hatch.config.ts` lists them; a `tenant_plugins` row turns one on per tenant, with
  settings validated by the plugin's Zod schema.
- Extension points: events, filters, UI slots, routes (`/p/<id>/`, `/api/p/<id>/`), cron jobs, own D1 tables
  (prefixed with the plugin id), generated settings page.
- **Core never imports a plugin; plugins only use `src/server/plugins/api.ts`.** Plugin failures are logged and
  skipped, never blocking payment or orders (only `checkout.validate` may reject, before payment).
- Before adding a feature, decide core vs plugin: if only some trucks need it, it's a plugin.

## Key flows (detail in `docs/architecture.md`)
- **Kiosk:** menu → basket → checkout → Square Terminal checkout on the paired card machine → webhook →
  order saved → Durable Object broadcasts → KDS + print job queued.
- **QR:** scan truck QR → menu on phone → Web Payments (Apple Pay / Google Pay / card) → order number page that
  updates live → email receipt or printable receipt.
- **KDS:** WebSocket to the truck's Durable Object; tap to change status, cancel, refund, reprint. On reconnect,
  reload the full list of open orders.
- **Printer:** CloudPRNT polls; server answers job-ready, then serves the receipt.

## Commands
TBD until the app is scaffolded. Expected: `npm run dev`, `npm run build`, `npm test` (Vitest),
`npm run e2e -- --trace off` (Playwright), `npx drizzle-kit generate`, `npx wrangler d1 migrations apply`,
`npx wrangler deploy`. Update this section when they exist.

## Open questions (verify before building on them)
1. **Astro 7:** what changed vs Astro 5/6; how the Cloudflare adapter takes a custom Worker entry to export a
   Durable Object class and a `scheduled` (cron) handler; Actions/sessions APIs.
2. **Square app fees** (`app_fee_money`) available to UK sellers on the OAuth platform model; any approval needed.
3. **Apple Pay domain verification** for every tenant subdomain with the Web Payments SDK.
4. **Email:** whether Cloudflare's transactional email sending is available on the plan; otherwise Resend via `fetch`.

## Docs
- `docs/architecture.md`: components, data flows, tenancy, offline/4G.
- `docs/decisions.md`: why each choice was made (read before proposing a change of stack).
- `docs/features.md`: parity list from the legacy system + new features, MVP vs later.
- `docs/roadmap.md`: phases.
- `docs/plugins.md`: plugin model, extension points, rules, examples.
- `docs/hosting-model.md`: AGPL-3.0 + paid hosted service, self-hosting.

## Working rules
- Keep docs current as you go: a decision goes in `docs/decisions.md`, a feature's status in `docs/features.md`,
  and this file only gets pointers and the hard rules.
- Licence is AGPL-3.0; anything hosted-service-specific (e.g. platform billing) belongs in a plugin, not core.
- Public repo: no client names, client figures, pricing numbers, credentials or personal details in code, docs,
  fixtures or commits. Use made-up demo data.
