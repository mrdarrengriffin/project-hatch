# Research plan: rethinking Hatch's structure (paused build, 2026-12-14)

**Status: done (2026-12-14).** The audit is `docs/legacy-audit.md`, the design is `docs/design.md`, and the
rebuild onto it is under way (`docs/roadmap.md`). Kept for the record of why and what the owner confirmed.

## Why we paused
Hatch was built feature by feature from `docs/features.md` (kiosk, KDS, sign-in, menu admin, real-time menu,
ingredient stock). It works, but it was never designed as a whole: there is no agreed domain model, admin
information architecture or settings model to fit each feature into. The owner's feedback:

- The **back end feels backwards**, as if the bigger picture wasn't considered. The front end is acceptable.
- The **admin structure is poor**. It should feel like a real back office, for example:
  - a **sidebar** with sections such as Products, Ingredients, Modifiers, Orders, Reports, Staff, Devices,
    Settings;
  - **Products** (e.g. a burger) that **contain ingredients**, defined in their own **Ingredients** section;
  - a **Settings** area covering the admin and the site (business details, kiosk, KDS, payments, hardware...).
- Long term the product must feel professional, at or above Square's own kiosk quality, but **end-to-end
  functionality comes before visual design**.

## What already exists (carries over)
On `main`, all authored by the owner: scaffold + kiosk → simulated payment → live KDS; option groups, allergens,
tags, badges; staff sign-in with roles (D19); owner menu admin with R2 photos and sold-out switches; real-time
menu updates to kiosks/KDS/admin; ingredient stock with recipes on products and options (`282bd57`).
Reusable as-is or nearly: pure pricing (`src/server/pricing`), stock maths (`src/server/stock`), auth
(`src/server/auth`), the TruckHub Durable Object and live events, tenancy, the devcontainer. Mostly the data
model's edges, the server module layout and the admin get reorganised.

**Uncommitted:** a finished Playwright setup, reported as passing `npm run e2e` 10/10 three runs in a row:
`playwright.config.ts`, `tests/e2e/` (auth setup + five flows: guards, kiosk→KDS, menu admin, live updates, the
50 → 40 → 30 patty stock example), `@playwright/test` in `package.json`, Chromium in
`.devcontainer/devcontainer.json`, test-server options in `astro.config.mjs`, `.gitignore`, and decision D23 in
`docs/decisions.md`. The `CLAUDE.md` rule ("verify with `npm run e2e`, `npm test`, JS or curl; screenshots only
for visual checks") was not added yet. Review, then commit or discard.

## Confirmed by the owner (2026-12-14, after the legacy audit)
All of these are in scope for the redesign (detail in `docs/legacy-audit.md`):
- **Sizes / variations**, where a truck uses them; each with its own price, cost and recipe.
- **Cost and margin**: cost per variation (or from the ingredient recipe), snapshotted on order lines, in reports.
- **Several brands per account**: one operator may run two companies or trucks, each with its **own Square
  account** linked separately (OAuth per brand), its own Square location, menu, devices and takings.
- **Locations**: settings can differ per location, and orders and end-of-day reports are attributed to one.
- **Cash**: customer chooses cash, the order waits as "awaiting cash", staff record it as **collected** (or not).
- **Void / refund / comp** as separate actions, each with a **preset reason**, kept for **auditing** and shown
  separately on the end-of-day report.
- Kiosk and KDS settings from the legacy system (splash, inactivity reset, pause, busy status, quick add, alerting
  statuses, item ticks, auto-print) become the Settings pages.

## Research to do
1. **How established systems are structured.** Square (Items, Variations, Modifiers, Inventory, Kiosk, KDS,
   Devices, Settings), Toast, Lightspeed Restaurant, Clover, Flipdish, plus food-truck-focused tools. For each:
   admin sections and navigation; how items, variations (sizes), modifiers and ingredients/inventory relate;
   menus per event, location or time of day; channels (kiosk, QR, online) and per-channel pricing; device
   management; how settings are grouped.
2. **Domain model.** Products vs variations vs modifier groups vs ingredients; recipes, stock and costing (gross
   margin); multiple menus and availability windows; locations and events (trucks move between pitches); how an
   order snapshots all of it; refunds and restocking.
3. **Legacy system audit.** Done: `docs/legacy-audit.md` (2026-12-14). Parity list updated in `docs/features.md`.
4. **UK rules that shape the data.** VAT on food (hot food 20%, much cold takeaway 0%, so a VAT rate per product,
   with receipts and reports showing it); allergen information rules; receipt requirements.
5. **Integrations and hardware.** Square Terminal API, Square Catalog API (could a truck import its existing
   Square items?), Square OAuth for each tenant, Star CloudPRNT, tablet kiosk mode.
6. **Back-end architecture.** One module per domain (catalogue, inventory, orders, payments, devices, settings,
   staff), each with a single service layer; a consistent action/API style; validation and tenancy at that
   boundary; where plugins hook in; testing strategy (unit + Playwright e2e).

## Output expected
Draft written: `docs/design.md` (2026-12-14), awaiting the owner's review.

1. A research write-up with sources.
2. A proposed **domain model** (tables and relationships) and an **admin information architecture** (sidebar,
   sections, what each page does, the settings model).
3. A proposed **server module layout**.
4. A revised `docs/roadmap.md`, plus migration steps from the current code.

The owner reviews all of it before anything is rebuilt.

## Open questions for the owner
- ~~WordPress backup~~: received and audited (kept outside the repo).
- Competitors: the owner has used Square only, so research anchors on Square's model.

## How the owner wants to work
- **One session.** Do the work in the session they're talking to. No separate side sessions relaying messages.
  Read-only helpers for research only if they agree first.
- **Commits** carry only the owner as author: no Claude co-author or "Generated with" lines. Commit when asked.
- **Verify cheaply:** prefer `npm test`, Playwright (once set up), JS in the browser or `curl`. Screenshots only
  when the look is what's being checked.
- **Watch context size** and suggest a fresh session before it runs out.
- Design inspiration is in four Figma files (links kept in Claude's local memory, not in this public repo).
