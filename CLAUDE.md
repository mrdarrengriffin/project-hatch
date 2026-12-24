# Hatch

Multi-tenant ordering platform for food trucks: self-service kiosk, card machine payments, QR ordering, live kitchen
display (KDS), receipt printing, an admin per business, and the Console (platform admin). It replaces a legacy
WordPress + WooCommerce system that trucks still use daily; Hatch must reach parity, then clients move across.
Status and next steps: `docs/roadmap.md`. Read this file, then only the doc the task needs (index below).

## Hard rules
- **TypeScript, strict.** **Astro 7, native:** pages and UI are `.astro`; browser code is bundled `<script>`s and, for
  repeated components, custom elements. **No UI frameworks (React, Vue, Svelte…), no islands.**
- **Cloudflare only** (Workers, D1, KV, R2, Durable Objects, Cron, AI Gateway). **Payments behind the provider
  interface** (D49, `src/providers/payments/types.ts`): Square today; core never calls a provider's API directly. No new
  platform, provider or dependency without a decision in `docs/decisions.md`.
- **Dependencies:** runtime `astro`, `@astrojs/cloudflare`, `drizzle-orm`. Prefer the platform
  (`fetch`, Web Crypto, `astro/zod`); call vendor REST APIs with `fetch`, never SDKs.
- **Content Security Policy (D48):** no inline handlers (`onclick=""`), no `<script is:inline>`, no `javascript:` links.
  Not enforced in dev: check script changes with `SIMULATE_PAYMENTS=yes npm run build && npm run preview`.
- **Money is integer pence;** rates in basis points. **Every tenant row has `tenant_id`** and every query filters by it;
  the tenant comes from the subdomain or the signed-in user, never from client input.
- **Orders snapshot at payment** (lines, prices, discounts, taxes as JSON); order statuses are per-tenant data. Payment
  state comes from the provider (webhook, or Hatch asking it), never from the browser. Times stored UTC, shown
  Europe/London.
- **Everything is core (D55), no plugins.** A feature only some trucks want is still built in; the Console decides which
  businesses get it and the owner switches it on. An optional feature that fails never blocks payment or orders.
- **Public repo, AGPL:** no client names, figures, pricing, credentials or personal details anywhere (code, docs,
  fixtures, commits). Demo data is made up; never use the name "Leah". Secrets live in `.dev.vars` (untracked).
- **Pages and actions call module services** (`src/modules/<domain>/service.ts`), never Drizzle tables. Imports use `~/`.
  Screen wording follows `docs/structure.md`.

## How we work
- **One feature at a time, tracked in its GitHub issue.** The issue is the feature's record: what and why, the plan,
  decisions made along the way, and where it stands. Anyone (or any session) picking it up should be able to start from
  the issue alone. Keep it short enough to read in a couple of minutes.
- **Work on `main`**, small commits, pushed as you go. **Migrations:** `npm run db:generate -- --name <what>`; never
  edit one that's been pushed.
- **Status: prototype, still testing** (owner, 2026-12-24). Deploy to the test site (hatch-app.dev, `docs/deploy.md`) whenever
  work is checked and pushed, its database migrations included, without asking. Once the owner says Hatch is in production,
  change this line: every deploy and live migration then needs their yes first.
- **Git:** commits carry only the owner as author (no AI co-author trailers or "Generated with" footers). Stage files by
  path, never `git add -A`.
- **Checking work:** unit tests beside the code (`npm test`; service tests against a local D1 are `*.db.test.ts`, D69), `npx tsc --noEmit`, and a look at new UI in the browser.
  The Playwright e2e suite is paused: don't run or update it.
- **Hatch is a placeholder name** (#35): any new stored or outside-facing name containing it (a cookie, storage key,
  prefix, account, domain, provider app) goes on #35's list. "The hatch" (the truck's serving window) is just a word.
- **Keep docs current:** a decision in `docs/decisions.md`, a feature's status in `docs/features.md` and
  `docs/roadmap.md`. This file only holds rules and pointers.

## Commands
- `npm run dev` (http://localhost:4380) · `npm test` · `npx tsc --noEmit`
- `npm run db:migrate:local` after pulling · `npm run db:reset:local` for a fresh local DB with the demo seed (logins in
  `scripts/seed/0001_demo.sql`; the Console's in `0002_console.sql`)
- `npm run generate-types` after changing bindings in `cloudflare.config.ts`
- Hosts: `localhost` is the `demo` business (dev only; in `npm run preview` use `demo.localhost`), `<slug>.localhost` another, `console.localhost` the Console. Design lab
  (throwaway, git-ignored): `public/lab/`, served at `/lab`.

## Docs (`docs/`)
`roadmap` status and next steps · `setup` setting up a machine to work on Hatch · `structure` who uses Hatch, navigation,
on-screen words · `design` domain model, modules · `architecture` stack, repo layout, flows, tenancy, open questions ·
`decisions` why each choice (read before changing the stack) · `features` parity list · `providers` payment and printer
providers · `research/payments` every way to take payment in the UK, compared (Dec 2026) · `research/loyalty` receipts by QR code, accounts and loyalty: an idea only (Dec 2026) · `deploy` the test site on Cloudflare · `printing` Star CloudPRNT · `ai-photos` AI menu photos · `time-slots` spec for collection times · `legacy-audit` the old
system · `hosting-model` licence and hosted service · `archive/` historical plans.
