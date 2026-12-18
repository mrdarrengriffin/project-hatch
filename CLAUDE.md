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
- **Dependencies:** runtime `astro`, `@astrojs/cloudflare`, `drizzle-orm`, `bootstrap` (CSS only). Prefer the platform
  (`fetch`, Web Crypto, `astro/zod`); call vendor REST APIs with `fetch`, never SDKs.
- **Content Security Policy (D48):** no inline handlers (`onclick=""`), no `<script is:inline>`, no `javascript:` links.
  Not enforced in dev: check script changes with `npm run build && npm run preview`.
- **Money is integer pence;** rates in basis points. **Every tenant row has `tenant_id`** and every query filters by it;
  the tenant comes from the subdomain or the signed-in user, never from client input.
- **Orders snapshot at payment** (lines, prices, discounts, taxes as JSON); order statuses are per-tenant data. Payment
  state comes from the provider (webhook, or Hatch asking it), never from the browser. Times stored UTC, shown
  Europe/London.
- **Plugins** (`docs/plugins.md`): core never imports a plugin; plugins only use `src/modules/plugins/api.ts`; a plugin
  failure never blocks payment or orders. Only some trucks need it? Then it's a plugin.
- **Public repo, AGPL:** no client names, figures, pricing, credentials or personal details anywhere (code, docs,
  fixtures, commits). Demo data is made up; never use the name "Leah". Secrets live in `.dev.vars` (untracked).
- **Pages and actions call module services** (`src/modules/<domain>/service.ts`), never Drizzle tables. Imports use `~/`.
  Screen wording follows `docs/structure.md`.

## How we work (detail: `docs/working.md`)
- **One lead session** owns `main`: it merges lanes, keeps docs and decisions in order, and is where direction is set.
  **Lanes** are sessions working on one issue each, in their own worktree and branch (`npm run lane -- <name>`).
- **In a lane:** never push to or merge into `main`. When done: `npm run lane:sync`, commit the migration (if any),
  number any new decision, then say "ready to merge" with a short summary. The lead merges with `--ff-only`.
- **Migrations** are generated on top of the latest `main` only (`npm run lane:sync` does it in a lane); never edit one
  that's been merged. **Decisions** get their number at hand-off, after syncing.
- **Git:** commits carry only the owner as author: no Claude co-author trailers, no "Generated with" footers. Stage files
  by path, never `git add -A`. The lead pushes `main` after each commit, pulling with `--rebase` first.
- **Checking work:** unit tests beside the code (`npm test`), `npx tsc --noEmit`, and a screenshot of new UI (measure
  computed styles against a chosen lab design). The Playwright e2e suite is paused: don't run or update it.
- **Keep docs current:** a decision in `docs/decisions.md`, a feature's status in `docs/features.md` and
  `docs/roadmap.md`. This file only holds rules and pointers.

## Commands
- `npm run dev` (http://localhost:4321; a lane uses the port in its `.lane.json`) · `npm test` · `npx tsc --noEmit`
- `npm run db:migrate:local` after pulling · `npm run db:reset:local` for a fresh local DB with the demo seed (logins in
  `scripts/seed/0001_demo.sql`; the Console's in `0002_console.sql`) · `npm run db:generate -- --name <what>` (lead only)
- `npm run lane -- <name> [issue]` · `npm run lane -- list` · `npm run lane -- remove <name>` · `npm run lane:sync`
- `npm run generate-types` after changing bindings in `cloudflare.config.ts`
- Hosts: `localhost` is the `demo` business, `<slug>.localhost` another, `console.localhost` the Console. Design lab
  (throwaway, git-ignored): `public/lab/`, served at `/lab`.

## Docs (`docs/`)
`roadmap` status and next steps · `working` lanes, merging, machine setup · `structure` who uses Hatch, navigation,
on-screen words · `design` domain model, modules · `architecture` stack, repo layout, flows, tenancy, open questions ·
`decisions` why each choice (read before changing the stack) · `features` parity list · `providers` payment and printer
providers · `printing` Star CloudPRNT · `plugins` plugin model · `ai-photos` AI menu photos · `legacy-audit` the old
system · `hosting-model` licence and hosted service · `research-plan` origins of the redesign.
