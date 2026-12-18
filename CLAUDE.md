# Hatch

Hatch is a multi-tenant ordering platform for food trucks: self-service kiosk, card machine payments, QR ordering
from customers' phones, a live kitchen display (KDS), receipt printing, and an admin for products, discounts,
orders and reports.

It replaces a legacy system built in 2020-22 on WordPress + WooCommerce (a set of custom plugins, themes and a Vue
kitchen display, one WordPress site per client). Trucks still run that system daily. Hatch must reach feature
parity, then clients move across. Status: **rebuilt on the redesigned domain model (`docs/design.md`, steps 1-7
done); next steps in `docs/roadmap.md`.** Working locally with simulated card payments: one brand per business
for now (D35; the model supports several), catalogue (items, sizes, modifier lists, menus), kiosk (card, cash; kiosks and the KDS pair by a code from the admin or KDS, D43), live KDS (ordering
open/pause/close, cash pinned, void/refund/comp), admin (orders, catalogue, stock per truck, settings, end-of-day and sales
reports), receipt printing (Star CloudPRNT, D33). Dev logins: see the demo seed (`scripts/seed/0001_demo.sql`; the Console's in `0002_console.sql`); staff and access with role permissions (D43).
Console (platform admin, D46, #12): businesses, owner invites, support access, health board and problems log, AI settings
per business (D50; the photo feature itself, #11, is next).
Square works end to end: Connect Square (live or test mode), card machines paired from the KDS, Terminal payments,
refunds (D34-D38). Admin restructure under way (`docs/structure.md`).

This file is the entry point for any new session. Read it, then only the `docs/` file the task needs.

## Hard constraints
- **TypeScript everywhere.** Strict mode.
- **Astro 7, native.** Pages and UI are `.astro` components. Browser behaviour = `<script>` tags in TypeScript
  (bundled by Astro, run once per page) and, where a component appears many times, custom elements (web
  components). **No React, Vue, Svelte, Solid, Preact or any other UI framework, and no islands.**
- **Cloudflare only** for hosting and infrastructure (Workers, D1, KV, R2, Durable Objects, Cron Triggers).
  **Square** for payments today, behind the payment provider interface (D49: `src/providers/payments/types.ts`; core never
  calls a provider's API directly). No other platforms or providers unless a decision in `docs/decisions.md` adds one.
- **Minimal dependencies.**
  - Runtime: `astro`, `@astrojs/cloudflare`, `drizzle-orm`; `bootstrap` (CSS only, admin pages, D25).
  - Dev: `cf` (Cloudflare CLI, replaces `wrangler`; see D13), `drizzle-kit`, `vitest`, `playwright`, `typescript`.
  - Anything else needs a written reason in `docs/decisions.md`. Prefer the platform: `fetch`, Web Crypto,
    `astro/zod`, `localStorage`. Call vendor REST APIs with `fetch`, not their SDKs.
- **Content Security Policy (D48):** pages only run scripts Astro built. No `onclick=""`-style handlers, no
  `<script is:inline>`, no `javascript:` links; it isn't enforced in dev, so check script changes with `astro preview`.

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

## Repo layout
```
src/pages/            kiosk/, kds/, admin/, order/ (QR, later), api/ (webhooks, CloudPRNT, exports)
src/modules/<domain>/ catalogue, inventory, orders, payments, live, tenancy, settings, ... (D24): each has
                      inputs.ts, service.ts (queries + tenancy), actions.ts, tests beside the code
src/server/           cross-cutting: db, auth, context (Ctx), errors (AppError), actions (guarded), media, time
src/actions/index.ts  names each module's actions for Astro
src/providers/<area>/  payment and printer providers behind core interfaces (D33, D49): payments/square, printers/star, ...
src/plugins/<id>/     plugins: order-tracker, time-slots, billing, ... (plugin API in src/modules/plugins/)
src/db/schema.ts      Drizzle schema (relative imports only: drizzle-kit loads it without the ~/ alias)
src/client/           browser-only modules imported by page <script>s (e.g. the kiosk basket)
src/components/       Astro components; AdminShell = back-office layout (sidebar, Bootstrap CSS, D25)
src/worker.ts         custom Worker entry: KDS WebSocket route, Durable Object export, cron handler
cloudflare.config.ts  Worker name, bindings, exports, cron triggers (read by the adapter; no wrangler config)
migrations/           D1 migrations generated by drizzle-kit
scripts/seed/         demo data, applied locally as a separate migration set (never in production)
tests/e2e/            Playwright flows (D23)
.devcontainer/        the dev environment (Node 24)
hatch.config.ts       which plugins are compiled into the build
docs/                 design, architecture, decisions, features, roadmap, plugins, hosting model
```
Imports use `~/` for `src/`. Pages and actions call module services, never Drizzle tables directly.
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
- **Core never imports a plugin; plugins only use `src/modules/plugins/api.ts`.** Plugin failures are logged and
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
Develop in the devcontainer (Node 24; Astro 7 needs Node ≥ 22.23). It installs deps, generates types and
resets the local DB on create. The app is served on http://localhost:4321 inside the container, published on
host port **4380**. Bare `localhost` serves the `demo` tenant in dev; `<slug>.localhost` picks a tenant. `console.localhost` is the Console
(platform admin, D46); `node scripts/console-user.ts` makes a platform user for production.
- `npm run dev`: Astro dev server (workerd, local D1/KV/DO state in `.cloudflare/state`)
- `npm test`: Vitest · `npx tsc --noEmit`: type-check
- `npm run e2e`: Playwright end-to-end flows on their own server (:4322) and fresh database (D23). **Paused
  (2026-12-17, the owner's call): too slow for day-to-day work.** Don't run or update it; it will be redone later.
  Verify features with unit tests (`npm test`; add tests for each feature's logic), the type-check, and a quick
  screenshot of new UI.
- Design lab: throwaway UI explorations in `public/lab/` (git-ignored), served at `/lab` by the dev server.
- **No file watching on this mount:** the dev server doesn't reliably see new or edited files. Restart it after every
  code change, before anyone (or a screenshot) uses the app: `npm run dev:restart` (runs it in the background; then
  `npx astro dev status`, `npx astro dev logs`, `npx astro dev stop`).
- `npm run generate-types`: regenerate `Env` types from `cloudflare.config.ts` after changing bindings
- `npm run db:generate`: new migration from `src/db/schema.ts`
- `npm run db:reset:local`: wipe local state, apply migrations, then the demo seed
- Deploy: not set up yet (`cf d1 create hatch`, put its id in `cloudflare.config.ts`, then deploy).

## Open questions (verify before building on them)
1. ~~**Astro 7** custom Worker entry~~: answered, see D13.
2. **Square app fees** (`app_fee_money`) available to UK sellers on the OAuth platform model; any approval needed.
3. **Apple Pay domain verification** for every tenant subdomain with the Web Payments SDK.
4. **Email:** whether Cloudflare's transactional email sending is available on the plan; otherwise Resend via `fetch`.

## Docs
- `docs/research-plan.md`: why the build paused for a redesign, and what the owner confirmed (done).
- `docs/structure.md`: **who uses Hatch, the admin navigation, settings sections and the words to use on screen** (agreed
  2026-12-16). Follow it for any page or label.
- `docs/design.md`: **the design being built.** Domain model, admin sidebar, settings model, module layout, legacy
  coverage, migration steps.
- `docs/architecture.md`: components, data flows, tenancy, offline/4G.
- `docs/decisions.md`: why each choice was made (read before proposing a change of stack).
- `docs/legacy-audit.md`: how the legacy WordPress system actually works (from a client backup) and what it
  means for Hatch's design.
- `docs/features.md`: parity list from the legacy system + new features, MVP vs later.
- `docs/roadmap.md`: phases.
- `docs/plugins.md`: plugin model, extension points, rules, examples.
- `docs/providers.md`: payment providers, card machine capability levels and printer makes (D49): the plan for more than Square.
- `docs/printing.md`: what the Star CloudPRNT printers can do (fonts, widths, images, codes, accessories) and how Hatch
  uses them; the reference for receipt design.
- `docs/hosting-model.md`: AGPL-3.0 + paid hosted service, self-hosting.
- `docs/ai-photos.md`: AI menu photo research (#11): models tested, prompting lessons, the pipeline to build, prompts.

## Working rules
- **Git:** commits and PRs carry only the user as author: no Claude co-author trailers, no "Generated with"
  footers. Work on `main` and push after each commit (the owner asked for this, 2026-12-15).
- Keep docs current as you go: a decision goes in `docs/decisions.md`, a feature's status in `docs/features.md`,
  and this file only gets pointers and the hard rules.
- Licence is AGPL-3.0; anything hosted-service-specific (e.g. platform billing) belongs in a plugin, not core.
- Public repo: no client names, client figures, pricing numbers, credentials or personal details in code, docs,
  fixtures or commits. Use made-up demo data.
