# Decisions

Short records of why the stack is what it is. Add a new entry rather than silently changing a choice.

### D1. Native Astro components, no UI framework
Astro components render on the server only; browser behaviour comes from bundled `<script>` tags and custom
elements. The screens are simple enough (a menu, a basket, a list of orders) that a framework runtime isn't worth
the dependency or the extra JS on weak 4G. Revisit only if basket logic becomes genuinely complex.

### D2. Cloudflare, not Netlify
Cloudflare has everything needed in one platform: Workers, D1 (database), KV, R2, Durable Objects (realtime) and
Cron Triggers. Netlify would need extra services for the database and realtime. Astro has a first-class
Cloudflare adapter.

### D3. No Directus (or other headless CMS)
Directus was considered for the admin, but it needs a long-running Node server and its own database host, which
doesn't fit Cloudflare. The admin is built as Astro pages instead: more to build, but one codebase and nothing
extra to patch.

### D4. D1 (SQLite), not MongoDB
Mongo would mean a second vendor (Atlas), a heavy driver on Workers and network hops out of Cloudflare. The data
is relational (orders → lines → products/extras; tenants, discounts, statuses) and reports are SQL aggregates.
The one document-shaped need, an order as paid, is a JSON snapshot column.

### D5. Square for every payment
The existing trucks use Square card machines. Google Pay / Apple Pay are wallets, not processors: they hand over
a token something must charge. Square's Web Payments SDK shows Apple Pay, Google Pay and card on our own checkout
page, and every channel (kiosk, card machine, QR) lands in the tenant's one Square account, with platform fees
via `app_fee_money`, refunds and reports working the same way. (Since D49, Square is one provider behind an interface; platform fees
work through any provider, or by invoice, D10.)

### D6. WebSockets on Durable Objects for the KDS
One Durable Object per truck holds the KDS connections (Hibernation API, so idle screens cost almost nothing)
and broadcasts order events. Instant updates and far fewer requests than polling. Clients reload all open orders
on reconnect. The receipt printer still polls because CloudPRNT works that way.

### D7. One repo, one Worker
Kiosk, KDS, admin, QR ordering, API routes, Durable Object and cron all ship as one Astro app and one deploy.

### D8. Printable HTML, not a PDF library
Receipts and reports are printable HTML pages; the browser saves them as PDF. Add `pdf-lib` only if a true
one-tap PDF download becomes a requirement.

### D9. `fetch` over vendor SDKs
Square (and the email provider, if one is needed) are called with `fetch` and typed by hand; webhook signatures
are verified with Web Crypto. Keeps the bundle small and Workers-compatible. Exception: Square's Web Payments
SDK, which is a browser script from Square's CDN (required for Apple Pay / Google Pay), not an npm dependency.

### D10. Platform fees per payment, with a monthly minimum
To be built in core (D55), off unless switched on in the Console, so self-hosted installs charge nothing. The platform charges a configurable percentage per channel,
plus a configurable monthly minimum topped up by invoice. Square is one card provider of several (D49): where the
provider can take the fee from each payment (Square: `app_fee_money`) it does, and nothing is invoiced in a normal
month; where it can't, or the provider charges a fee on the fee, the business is invoiced instead. Square is likely the
only provider that can take the fee, and Hatch may well not use Square, so **invoicing is likely the usual route**. The price shape
is still open (#23).

### D11. AGPL-3.0, with a paid hosted service
Open source so trucks and developers can trust and self-host it; AGPL so anyone running a modified copy as a
service must share their changes. Revenue comes from the hosted service (setup, hardware, support, updates), not
from the code. Detail in `docs/hosting-model.md`.

### D12. Build-time plugins, enabled per tenant
**Replaced by D55** (everything in core; the Console decides what each business gets).
Some features only matter to some trucks (order tracker, time slots, platform billing). Workers can't load code
at runtime, so plugins are compiled into the one Worker from `src/plugins/<id>/`, listed in `hatch.config.ts`,
and switched on per tenant in `tenant_plugins` with Zod-validated settings. Extension points are events, filters,
UI slots, routes, cron jobs and own tables. Core never imports a plugin, and a failing plugin never blocks a
payment. This keeps core small and the hosted service's billing out of the open-source core. Detail in
`docs/plugins.md`.

### D13. Astro 7 on Cloudflare: `cloudflare.config.ts`, the `cf` CLI, a custom Worker entry
`@astrojs/cloudflare` 15 no longer reads `wrangler.jsonc`: the Worker (bindings, Durable Object exports, cron
triggers) is declared in `cloudflare.config.ts` with `cf/config`, and the `cf` CLI replaces `wrangler` for
types (`cf workers types`, which infers `Env` from the config) and D1 migrations. The entry is `src/worker.ts`:
it calls the adapter's `handle` from `@astrojs/cloudflare/handler`, re-exports `TruckHub`, adds `scheduled`,
and serves the KDS WebSocket upgrade itself so the 101 response never passes through Astro. The Worker reaches
its own Durable Object with `exports.TruckHub.getByName(tenantId)` from `cloudflare:workers` (no binding).
Because `Env` is inferred from a config that imports the entry, functions in the entry's import graph that
touch `env` need explicit return types, or TypeScript reports a type cycle.

### D14. Develop in a devcontainer
Astro 7 needs Node ≥ 22.23, and workerd/esbuild ship native binaries, so development runs in
`.devcontainer/` (Node 24) with `node_modules` in a named volume. Same setup for every contributor and
self-hoster.
Superseded 2026-12-18: development runs in WSL on port 4380 (`docs/setup.md`); the dev container was removed.

### D15. Simulated payments until Square lands
`PAYMENTS_MODE` (`simulated` | `square`) in `cloudflare.config.ts`. In simulated mode the kiosk shows
Approve / Decline buttons that call `/api/dev/simulate-payment`, which stands in for Square's
`terminal.checkout.updated` webhook and goes through the same `markOrderPaid` path. The route returns 404 in
any other mode. The flow shape (pending order → payment started → result by webhook) is already the real one.
Since D49 the modes are `simulated` | `live` (card payments through the business's card provider); `square` is still
read as live.

### D16. Local D1 id and demo seed
The `cf d1` commands take a database id, not a binding name, so the D1 binding has a fixed placeholder id for
local development; it is replaced by the real id before the first deploy. `cf d1 query` has no local mode, so
demo data lives in `scripts/seed/` and is applied as a second migration set (`--table seed_migrations`),
locally only.

### D17. Option groups instead of flat extras
Products offer **option groups** (`option_groups`, `options`, linked by `product_option_groups`), each with
`min_select` / `max_select`: `1/1` is a required single choice ("Choose your crust"), `0/3` is "up to 3"
add-ons, free options cover removals ("No onion"). Groups belong to the tenant and are shared across products, so
"Want a drink?" is defined once. Options can be sold out, pre-selected (`is_default`) or shown as picture tiles (a photo, else the option's drawn icon, #34)
(`show_images`). The basket sends only option ids; `priceOptions` re-checks every rule on the server, and the
order snapshot keeps each option with its group name. Allergens use the 14 UK categories
(`src/server/menu/labels.ts`) and are stored per product. Option-level allergens and nested options
(a choice that opens another group) are left out until a truck needs them.

### D18. Keeping the dependency surface small
Three runtime dependencies (`astro`, `@astrojs/cloudflare`, `drizzle-orm`); everything else is the platform.
What actually runs in production is the bundled Worker (about 870 KB, 220 KB gzipped): Astro's runtime,
Drizzle and our code. The ~250 packages in `node_modules` are mostly build tooling (Vite, esbuild, workerd,
drizzle-kit) that never ships. `npm audit` findings are therefore triaged by where they run:
- *Shipped in the Worker*: fix immediately.
- *Build/dev only* (as of 2026-12: moderate issues in `svgo`/`css-what` via Astro's SVG optimiser, and an old
  `esbuild` inside `drizzle-kit`): track upstream, update when fixed; npm's suggested "fixes" are major
  downgrades and are not applied.
New dependencies still need a reason recorded here.

### D19. Sign-in without an auth library
Users belong to one tenant (`owner` or `staff`) or to none (`platform`). Passwords are hashed with PBKDF2-SHA256
from Web Crypto at 100,000 iterations (the most Workers allows), stored with their parameters so the cost can be
raised later. Sessions are Astro sessions in KV (httpOnly, SameSite=Lax, Secure in production). Guessing is slowed
per email (10 failures in 15 minutes), and unknown emails are checked against a decoy hash so response time doesn't
reveal which emails exist. The KDS WebSocket, which bypasses Astro, is authorised by a one-time ticket in KV.
Passkeys or a per-IP limit (Cloudflare's rate-limiting binding) can be added later without changing this.

### D20. Menu admin: plain forms on Astro Actions, photos in R2
Admin pages are server-rendered `.astro` pages whose forms post to Astro form actions (`accept: 'form'`), so
they work without JavaScript; the page reads the result and redirects on success (post/redirect/get), or shows
the error with field messages. Input is validated with `astro/zod` schemas in `src/server/menu/validation.ts`
(prices typed as pounds, stored as pence); writes live in `src/server/menu/admin.ts` and always filter by
`tenant_id`. Owner actions are `menu.*`, sold-out switches are `stock.*` (any staff); the middleware guards
both prefixes and every handler checks the role again. Order is changed with ↑/↓ buttons that rewrite the
siblings' `sort` as 0..n in one batch. In a single-choice group, pre-selecting an option clears the others;
otherwise more defaults than `max_select` is refused. Deleting a category needs it empty; deleting a product
or group removes its links (orders keep their snapshot).
Photos go in the `MEDIA` R2 bucket (`IMAGES` is the adapter's Cloudflare Images binding). The browser shrinks
them to 1200px WebP/JPEG before upload; the server accepts at most 5 MB (action body limit 6 MB), checks the
file's first bytes for JPEG/PNG/WebP, and stores it as `<tenant id>/<uuid>.<ext>`. `/media/<uuid>.<ext>`
serves it with a year's immutable caching, rebuilding the key from the request's tenant so one truck can't
read another's files. Replaced and deleted photos are removed from R2, best effort.

### D21. Live menu updates over the truck's Durable Object, with socket audiences
Every successful menu or stock action broadcasts `menu.changed` (no data) via `TruckHub`. Sockets are tagged
at accept time with an audience: `kds` (ticket-checked, as in D19) or `menu` (public, no ticket, at
`/api/menu/ws`). The Worker sets the audience header itself, overwriting any the client sent, and
`audiencesFor` sends order events to `kds` only and `menu.changed` to both, so a public socket never sees order
data. On `menu.changed`, and on every reconnect (changes may have been missed), the kiosk fetches its own page
and swaps in the server-rendered menu, so the HTML has one source. Then `Basket.setMenu` keeps only lines that
pass the server's `priceOptions` rules and reprices the rest, and an open product sheet is redrawn (name,
description, tags, allergens, options, price) keeping valid choices, or closed if the product sold out.
Shown prices are display only: checkout re-prices on the server. `/kds/stock` redraws its lists the same way. Admin pages reload, unless the owner has
typed into a form, in which case they show a banner. Public sockets are cheap to hold (Hibernation API); a
per-IP connection limit can be added later if abuse shows up. A change in the moment between page load and
the socket opening is caught at the next change or reconnect.

### D22. Ingredient stock through recipes, in core
Stock is tracked per ingredient or stocked good (`stock_items`: integer quantity, `each` or `g`, optional
low-stock level), not per product. A product's recipe (`product_stock`) says what one uses; an option's
(`option_stock`) adds to it, or takes away with a negative amount ("No bun": −1 bun). Per item, a removal can't
take the total below zero. Plain product stock is a one-line recipe (Cola: 1 can); no recipe means unlimited, so
trucks that don't track stock see no change. That's why it's core rather than a plugin: it changes sold out and
checkout, which plugins can't, and it costs nothing when unused.
The maths is pure (`src/server/stock/stock.ts`): usage = (base + chosen options) × quantity, summed over the
basket. The menu computes sold out per product (base recipe) and per option on that product (base + option),
OR'd with the manual switch. `priceBasket` takes the stock levels and refuses a basket whose total use exceeds
what's left, so two lines can't share the last patties, and stores the use in the order snapshot.
`markOrderPaid` takes stock from that snapshot (so later recipe edits change nothing) in one batch. A payment
is already approved by then, so a count may go negative when two kiosks race for the last item: that's logged,
not an error. Failed and expired payments take nothing. Crossing the low-stock level sends `stock.low` to the
KDS only. Every stock write sends `menu.changed`, so kiosks update live (D21). Counts can be set by staff; the
counts form sends only the rows someone changed, so a form left open during service can't undo sales. Restock
on refund or cancel will be an owner choice on that action, once refunds exist.

### D23. Playwright end-to-end tests on their own server and database
`@playwright/test` is a dev dependency (CLAUDE.md already listed Playwright); Chromium is installed in the
devcontainer with its system libraries (`npx playwright install --with-deps chromium`). Nothing ships to the
Worker. `npm run e2e` resets a separate local state (`.cloudflare/e2e-state`, via `cf ... --persist-to` and the
adapter's `persistState`), seeds it, and starts a second dev server on :4322 with `astro dev --ignore-lock`, so
it runs beside `npm run dev` on :4321 without touching that server or its data, and every run starts from the
same seed. A setup project creates the owner through `/setup` with generated values and saves the session; the
test files then run in order on one worker, since they share the database. Tests use role and text locators
and assertions, never screenshots; the reporter is one line per test, with traces kept only on failure. The
point is cheap, repeatable verification: sessions check features with `npm run e2e` instead of driving a
browser by hand.
Superseded 2026-12-18: development runs in WSL on port 4380 (`docs/setup.md`); the dev container was removed.

### D24. One module per domain, one shape per module
From the redesign (`docs/design.md` §11). Domain code lives in `src/modules/<domain>/` (catalogue, inventory,
orders, payments, live, tenancy, settings, and the rest as they arrive), each with the same files: `inputs.ts`
(Zod), `service.ts` (all queries; tenancy enforced here), `actions.ts`, tests beside the code. `src/server/` keeps
only cross-cutting pieces: `db`, `auth`, `context` (`Ctx` = db + tenant + user), `errors` (one `AppError` with
`invalid`/`not_found`/`conflict`/`forbidden`), `actions` (`guarded(roles, fn)`: role check, `Ctx`, error mapping,
so handlers hold no queries), `media`, `time`. `src/actions/index.ts` only names each module's actions. Imports
use the `~/` alias for `src/` (tsconfig paths; `vitest.config.ts` repeats it), except `src/db/schema.ts`, which
drizzle-kit loads without the alias. Unit tests moved from `tests/` to sit beside their modules; `tests/e2e/`
stays for Playwright.

### D25. Bootstrap CSS for the back office until the design pass (replaced by D63)
`bootstrap` (its CSS only; no Bootstrap JavaScript, no UI framework, so D1 stands) styles the admin. It is
imported by `AdminShell.astro` alone, so it ships only on admin pages; the kiosk and KDS keep their own CSS.
The page markup uses a few short class names (`.panel`, `.btn small`, `.row`...) that the shell maps onto
Bootstrap's variables, and bare inputs, selects and tables get Bootstrap's form-control/table look, so pages
stay terse. (Pico CSS was tried first and dropped: too plain for the owner.) To be replaced by Hatch's own
design tokens in the design pass.

### D26. Settings: typed groups, layered by scope
One `settings` table (tenant, scope, scope id, group, JSON values). Each group is a Zod object in
`src/modules/settings/groups.ts` whose fields all have defaults, with the scopes allowed to override it. Reading
resolves defaults → account → brand → location → device, field by field; each scope stores only what it
overrides, so the admin can show inherited values. Stored fields that no longer fit the schema are ignored, not
fatal. Live state (ordering open/paused) is not a setting; it belongs to the trading session.

### D27. The redesigned data model, as one fresh migration
`docs/design.md` §2-§7 implemented. Each module owns its tables (`src/modules/<module>/schema.ts`, gathered by
`src/db/schema.ts`; relative imports only, since drizzle-kit loads them). With no production database, the old
migrations were replaced by a single `0000_init.sql` and a new demo seed (two brands sharing a catalogue, sizes,
modifier lists with overrides, menus, ingredients and stock per truck, statuses, reasons, and made-up dev
logins `owner@demo.test` / `staff@demo.test`, password `demo-password`). Choices made while building:
- **Stock** levels are a cache of an append-only `stock_movements` ledger, written in the same batch. An order
  records the stock it will use (`orders.stock_used`) when created; it is taken when the order reaches the
  kitchen and put back once on a void (or a refund with restock).
- **Orders** are created `open`, then placed exactly once (`placeOrder`, idempotent) as `paid`,
  `awaiting_cash` or `comped`: that numbers them (per brand per day), sets the first status, takes stock and
  tells the KDS. Lines and modifiers are rows with names, prices, VAT, cost and allergens copied.
- **Money**: payments and refunds are rows; payment state on the order is the summary. Simulated card refunds
  complete at once; Square's will complete by webhook.
- **Void / refund / comp** share one `adjustments` table with a required reason (label copied). Voids put stock
  back by default; refunds don't; comps never do. Staff can void and comp from the KDS; refunds are managers'.
- **Sold out** is per brand (`sold_out` rows for an item, size or modifier); availability also follows the
  truck's stock.
- **One Durable Object per account** (not per brand): the catalogue is shared, so menu changes go to every
  screen; order and ordering events carry a brand id and screens ignore other brands'.
- **Screens pick their brand with `?brand=`** until device pairing lands (design §7).

### D28. Ordering is opened, paused and closed from the KDS
(Pause, unpause and close are also in the admin's Today since D54; opening stays on the KDS.)
Trucks put the tablet out when they're ready, so nothing schedules ordering. A brand's kiosk takes orders unless
staff paused it (for N minutes or until resumed) or closed it today. The first order opens a session by itself at
the last location; Pause and Close open one first if needed. Close ends the session; a session left open is
closed by the cron at the next business day. Opening hours are only shown to customers for now.

### D29. `@astrojs/check` for type-checking `.astro` files
Dev dependency only. `npx tsc` doesn't read `.astro` files, so page scripts and frontmatter went unchecked;
`npm run check` (`astro check`) covers them. Page scripts can't use `querySelector<HTMLSelectElement>` style
generics because the Workers types redefine `Element`; they cast instead.

### D30. Report figures have one definition
`src/modules/reports/summarise.ts` turns orders, payments, refunds, adjustments and lines into every figure, as
a pure tested function; the end-of-day page, the date-range page and the CSV all use it. Sales are orders that
took money (paid, part refunded, refunded); net = gross − completed refunds; VAT is what's inside gross; cost of
sales counts what was handed over for money, and comps are reported at menu price and at cost; margin = net −
VAT − cost. Cash still to collect is "outstanding", not sales. The end of day is per trading session: staff
enter the float when opening and the cash counted when closing (both optional), and the report shows expected
(float + cash taken − cash refunded) against counted. Closing also clears the brand's sold-out switches when the
stock setting says so. Reports are for managers and owners (`/admin/reports`, `/api/reports/*`).

### D31. The KDS design, made with the owner
Chosen from concepts on `/dev/kds/*` (dev only): the **ticket** is the legacy KDS card modernised (status-coloured
header with "number – name", a live timer that turns amber at 5 and red at 10 minutes, time placed, zebra rows,
extras grouped under their list name, channel and next-step button in the footer), rendered by
`src/client/kds/ticket.ts` so the KDS and the preview share one implementation, with a **compact** density (the
legacy Vue KDS's denser card). The **bar** is the legacy three-part bar: menu, Pause/Close (or Resume, or location +
float + Open) before the ordering badge; tabs in the middle; connection, clock and notifications on the right. The
tabs filter by **order type or order status**, a KDS setting per business or brand. The **board** is the legacy
column-wrap (tickets fill a column, then wrap), padded so the pulsing outline isn't clipped. The **ticket menu**
(•••) opens beside the ticket, level with its top, with everything else dimmed, as on the legacy KDS. Sounds,
prices and compact are per-screen switches (defaults from the KDS settings) until device settings arrive with
pairing. Redesigned screens use the `Screen` layout and our own tokens (`src/styles/tokens.css`), not Bootstrap.

### D32. Kiosks join through the KDS; no logins or settings on the kiosk
Each kiosk is a device with its own id, so orders record which kiosk took them and staff can take one offline. A
new tablet opening `/kiosk` is sent to `/kiosk/setup`: staff type a name and it **asks to join**, showing a 4-digit
match code; it gets a long-lived key in an httpOnly cookie (only its SHA-256 hash is stored). Staff **accept** it
from the KDS bell, which puts it on that KDS's brand; nothing can be changed on the kiosk itself. The KDS's
**Devices** panel renames kiosks, takes them offline (the kiosk shows "please order at the window") or brings them
back, removes them, and shows online/last seen (kiosks check in every 30 s via `/api/device`). The KDS shows the code in large digits and asks staff to confirm it matches the tablet before accepting.
**Rejecting** marks the tablet rejected: it shows "Not accepted" and stops asking until someone taps Ask again on it.
Join requests expire
after 30 minutes and at most 5 can wait per business, so a customer can't flood the KDS. Checkout only works from
an active kiosk and takes the brand from the device (no more `?brand=` on the kiosk; the KDS still uses it until
KDS screens are devices too). Card machines will pair to a kiosk from this same panel when Square lands.

**Staff meals** are not a kiosk option: staff order like a customer and pay by cash, then staff refund the order on
the KDS with the "Staff meal" reason. Refunding a cash order that hasn't been collected cancels the cash due rather
than paying anything out, and the order stays on the KDS until its status closes, since it is still made. Default
refund reasons include "Staff meal".

### D33. Card machines and printers are providers, not plugins; Star CloudPRNT spoken directly
Plugins (D12) are optional per-truck extras that are skipped when they fail. Payments and printing are the
order itself, so they can't work that way. Instead core defines a small interface for each and **providers**
implement it, in `src/providers/<area>/<provider>/`. Core builds what to print as a printer-independent
`PrintDocument` (text, rows, rules, QR, buzzer, cut: `src/providers/printers/document.ts`); a printer provider
lays it out for the paper width and encodes it. Adding another printer make, or later another payment provider,
means adding a provider, not changing the kiosk, KDS or orders.

The first printer provider is **Star CloudPRNT**, in TypeScript with no SDK (Star has none for Workers): the printer
polls `POST /api/cloudprnt/<printer key>`, fetches the job with `GET` (StarPRNT command bytes, UTF-8, or plain text
if that's all it accepts), and confirms with `DELETE`. Jobs live in `print_jobs` as documents and are rendered when
fetched, using the model the printer reports (58 mm mC-Print2 = 32 columns, 80 mm = 48). The printer key is a
per-business secret in the address, so stray printers can't reach a business. A printer we haven't seen **joins
like a kiosk (D32)**: it becomes a pending device and prints a slip with a 4-digit code, and staff accept it from the
KDS bell. The KDS Devices panel shows each printer's model, status (paper out and similar raise a KDS
notification), jobs waiting, and Test print / Clear queue / Take offline / Rename / Remove; tickets get Reprint.
New orders print on the brand's active printers when the KDS `autoPrint` setting is on; printing failures are
logged and never block an order. Unconfirmed jobs are offered again, up to 3 times. Beeps and the cash drawer use CloudPRNT job
headers (StarPRNT has no buzzer command; needs printer firmware 3.5+). Receipt logos are uploaded in the admin and
turned into black-and-white bitmaps in the browser (no image library on the server), stored at 58 mm and 80 mm
widths, and printed as raster images. The full capability reference is `docs/printing.md`.

### D34. Each brand connects its own Square account (OAuth); Hatch's Square app is platform config
Money goes from a business's card machines straight into **its own** Square account, so each brand connects its
account to Hatch with Square's OAuth code flow ("Connect Square", Admin → Settings → Square). Hatch's Square app
(registered once on Square's developer dashboard) only identifies Hatch: its application id, secret and webhook
signature key are operator secrets (Worker secrets; `.dev.vars` locally), never per-business settings, because they
are shared by every business and a leak would affect all of them. What belongs to a business lives with the brand:
its tokens, encrypted with AES-GCM under `SQUARE_TOKEN_KEY`, in `payment_connections`, plus its chosen location.
Hatch asks only for `MERCHANT_PROFILE_READ PAYMENTS_READ PAYMENTS_WRITE DEVICE_CREDENTIAL_MANAGEMENT DEVICES_READ`.
Tokens last 30 days and are refreshed weekly by the cron; a revoked connection shows "Disconnected by Square".

Square returns every owner to one registered address, so the platform host `auth.<domain>` (reserved; never a
business) serves only `/api/square/*`: the OAuth return (the signed, 15-minute `state` names the business and brand)
and, next, webhooks (matched to a business by merchant id). **Test mode** is a brand connected to Square's sandbox
(separate sandbox app credentials): by OAuth, or by pasting a sandbox access token, since sandbox OAuth needs the
test seller dashboard open. Sandbox has no real card machines; kiosks pair to Square's test device ids instead.
Plain `fetch`, Square-Version pinned (`2026-11-18`). Providers that need per-business API keys instead of OAuth
would keep them the same way (encrypted, per brand), entered on their settings screen.

### D35. One brand per business for now
Several brands per business (D2's "a business runs trucks under different names, sharing a catalogue") added a
brand switcher, `?brand=` addresses and per-brand settings to every screen, for a case no current client needs yet.
For now every business has exactly one brand, created with it, and all multi-brand controls are gone: no brand
switcher in the admin or KDS, no `?brand=` links, settings are business-wide (with locations and devices where they
apply), one receipt logo and one Square connection per business. `currentBrand(ctx)` returns the business's brand.
The data model keeps `brand_id` everywhere (orders, menus, stock, devices, payments), so bringing several brands back
later is a UI change, not a migration. A business that really is two trucks with two Square accounts would be two
businesses until then. Square connections are unique per brand and environment, so a business can hold a live and a
test-mode (sandbox) connection and switch between them.
**Confirmed 2026-12-22 (#37):** one business is one brand, with one list of items. A shop or truck that serves two
kinds of food on different days is still one business, not two brands. Screens never name a brand or offer a choice
of brand; sold out is one switch per item. Several brands can be built on top later.

### D36. Card machines pair to a kiosk from the KDS
A Square Terminal is a device (kind `terminal`) linked to one kiosk (`kiosk_id`), paired from the KDS Devices panel.
Live: Hatch creates a Square device code (Devices API, `TERMINAL_API`) and shows it; staff choose "Sign in with device
code" on the Terminal and type it (codes last 5 minutes). Square's `device.code.paired` webhook marks it paired, and
the KDS also checks the code every few seconds while it's showing, so a slow webhook doesn't matter. Only codes made
this way put a Terminal in Terminal API mode; a Terminal signed in with the seller's own login is ordinary Square POS.
Test mode: Square's sandbox has no Devices API or real hardware, so a kiosk picks one of Square's simulated card
machines (approves, 20% tip, customer cancels, times out, never picked up). Each kiosk can keep a live and a test card
machine; the business's Square mode decides which is used. Webhooks arrive at `auth.<domain>/api/square/webhook`
and are trusted only with a valid `x-square-hmacsha256-signature` (HMAC-SHA256 of the notification URL plus the raw
body, with the live or sandbox subscription key).

### D37. Card payments on the kiosk's Square Terminal
"Pay by card" creates a Square Terminal checkout on the kiosk's paired card machine (D36): amount in the location's
currency, Hatch's order id as `reference_id`, the payment row's id as the idempotency key (a retry can't charge
twice), tipping and the receipt screen from Payments settings, and a 3-minute deadline. The result is never taken
from the browser: Square's signed `terminal.checkout.updated` webhook settles it (COMPLETED: the payment and any tip
are recorded and the order goes to the kitchen; CANCELED: the order fails and the kiosk offers the basket again). As
a backup for a slow or lost webhook on a weak connection, the kiosk's status check asks Square directly, at most every
4 seconds per payment. The kiosk's Cancel cancels on the Terminal; if the customer has already paid, Square completes
it instead and it's kept. Without a paired card machine, card isn't offered (simulated payments remain for development
and tests).

### D38. Refunds go to Square first; the KDS ticket menu says what each choice does
Card refunds (from a void, refund or comp) are sent to Square **before** Hatch records anything: if Square refuses,
nothing is saved and staff see Square's reason. Square's PENDING refunds complete by the signed `refund.updated`
webhook. Hatch never records a card refund that didn't happen: only the simulator's own payments are refunded without
Square, and a card payment with no Square record is refused with "refund it in Square". The ticket menu groups the
choices with a line on what each does: **Cancel order (not made)** (money back, leaves the kitchen; a void),
**Refund (keep the order)** (money back, still made or kept: staff meal, unhappy customer), **Free (comp)**. A fully
refunded order shows **Remove from kitchen** instead of a dead end, and can still change status; trying to cancel or
refund it again explains what to do. (A refund doesn't stop an order: the legacy KDS removed every refunded order
from the screen whatever the reason, which lost staff meals and kept-but-refunded orders.)

**Amended 2026-12-22 (#49, A7): recorded first, then asked.** Asking Square first and recording after could lose a
refund Square made if the Worker stopped in between, and two refunds at once could both pass. Now the order is
**claimed** (one void, refund or comp at a time; a claim lapses after a minute), the adjustment and its refunds are
recorded (card ones as `requested`), and then Square is asked with the refund's id as the idempotency key. A refusal
removes the records and staff see Square's reason, as before; no answer leaves the refund `requested` ("Refund
pending") and the cron asks again with the same key, so it settles without ever refunding twice. If an order paid two
ways is only partly refunded, the part that went back is kept and staff are told about the rest. Money still due at
the window can only be cancelled in full.

### D39. Recent orders on the KDS
Closed orders leave the board after a minute (KDS setting), so the KDS has a **Recent orders** panel (clock button
in the bar): every order in the trading session, or the last session until the next one opens, finished ones
included, newest first with the last 30 minutes at the top, searchable by order number or name. Each order expands to
the actions that still apply (reprint, refund, comp, and cancel while it isn't closed), so a customer who comes back
can be refunded at the window without a manager. Older orders are in Admin → Orders. Who may refund is an open
question (GitHub issue #2).

### D40. Card machines are their own devices, assigned to kiosks; Hatch shows their health
Replaces the pairing part of D36. Card machines are a section of Devices (admin and KDS): a business pairs as many
Square Terminals as it has, then picks the kiosk each takes payments for (one per kiosk). An unassigned one is a
**spare**, swapped in from a dropdown when a card machine fails mid-shift; removing a kiosk makes its card machine a
spare. A kiosk offers card only with an assigned card machine that is paired, not paused and not reported offline by
Square; otherwise it shows "Cash only right now", or that it can't take payments if cash is off.

Health comes from Square's Devices API (`GET /v2/devices/{id}`, `DEVICES_READ`): status, battery and external power,
Wi-Fi or Ethernet with signal and IP, model, serial and software. Square refreshes it about every 15 minutes (no
webhook), so the cron checks every 5 minutes and staff can press **Check now**. Real Terminals report Wi-Fi signal in
dBm, shown as strong / OK / weak. The KDS bell warns when a card machine is disconnected, low on battery (20% or less
and not charging) or needs attention, and when a kiosk can't take card. A business with no card machines that takes
cash is cash only: no warning. Later: Square's `PING` terminal action for an on-demand reading.

### D41. One status per device, from everything each device can tell us
Every kiosk, card machine and printer has one status, worked out on the server by `src/modules/devices/health.ts`
and shown the same way on the KDS, in Devices and on Today: **ok**, **warn** (needs attention soon: paper low,
battery 20% or less and not charging), **bad** (stops it working: out of paper, cover open, disconnected, not
responding) or **off** (expected: taken offline, card paused, or switched off while the business is closed). A
device that stops checking in is only a problem while ordering is open or paused; the KDS bell shows warn and bad.
The KDS reloads every two minutes as well as on events, because a device that goes quiet sends nothing.

What each device reports:
- **Kiosk tablets** check in on load and every 30 s with a report: battery and charging (tablets only: desktop
  browsers report a pretend one; iPads don't share it), model (Chrome on Android, e.g. Samsung SM-X200), connection
  type, screen size, browser and OS, what it's showing (welcome, menu, a customer ordering, waiting for payment), and
  script errors since it loaded. Saved when something changes, or once a minute. Closing the tab says goodbye
  (sendBeacon), so it shows as closed within seconds; a crash or lost Wi-Fi shows after 90 s without a check-in.
- **Card** on a kiosk needs an assigned card machine. Hatch's development simulator only stands in for a business
  with no card machines at all. Without card, the kiosk says "Cash only right now" on the welcome screen and above
  the menu, and offers no card button.
- **Printers** (CloudPRNT, checked against a real mC-Print2 on firmware 3.8): status code (211 paper low, 410 out
  of paper, 420 cover open), model, firmware, paper and print width (`PageInfo`), poll interval, and whether a
  customer display or barcode scanner is connected, plus jobs printed and failed in the last 24 hours and the
  queue. Print width now sets the receipt's columns. The raw status bytes (ASB) aren't decoded: the status code
  already covers what staff act on.
- **Card machines:** Square's Devices API (D40).

### D42. Pause and Close never interrupt a customer
Pausing or closing ordering shows a full screen on the kiosk (the pause or closed message, like the offline
screen), but only once nobody is using it. A customer is using it from their first touch (tapping the welcome screen,
looking at an item) until they finish: order placed, **Start again**, or the inactivity timeout. Until then nothing
changes on their screen and they can still pay. The server lets that order through: the kiosk says it was finishing, or its last report (D41) shows a
customer ordering, which covers a kiosk that hadn't yet heard about the pause. A kiosk that wasn't in use when staff
paused can't start a new order.

Kiosks report straight away when a customer starts or finishes, so the KDS knows: while one is mid-order it shows
**Pausing · after the customer at <kiosk>** with **Cancel pausing**; then **Paused** with **Unpause**. Closing shows
**Closing · after the customer at <kiosk>** the same way. A tablet that dies mid-order holds "Pausing" until it
counts as not responding (90 s).

### D43. Staff and access: people sign into the admin; the KDS is a paired device
Agreed and built 2026-12-17. Replaces staff signing into the KDS with the admin login.

- **The admin is for people.** Each person has their own account (email and password) and one role: owner,
  manager or staff. Each role has a set of permission toggles with sensible defaults, such as see takings and
  reports, edit the menu, refund, and change settings. A business can change them, so nothing is hard-coded.
  Signing into the admin never signs you into a KDS, and the other way round.
- **The KDS is a device, not a login.** Trucks share one screen between two or three people, so the KDS is paired
  like a kiosk and has no user. One set of KDS rules per business, set in the admin: can refund, can cancel, can
  comp, show prices. A KDS can have an optional screen PIN that locks it. If a tablet is stolen, removing the device
  in the admin locks it out at once.
- **Refunds can need a manager PIN** (a toggle, off by default; may be removed later). Owners and managers set a
  personal PIN in the admin. When the toggle is on, a refund on the KDS asks for one, and the refund records who
  approved it.
- **Pairing starts on the trusted side.** Staff press "Pair a kiosk" or "Pair a KDS" in the admin or the KDS menu.
  That shows a code, which works once and expires after about 10 minutes, and it is typed into the new device: the
  same pattern as the Square Terminal (D40). Wrong guesses are limited. Nothing can ask to join uncalled, which stops
  join-request spam; this replaces the tablet-asks-to-join flow of D32. The first KDS is paired from the admin.
  Printers keep their printed claim code (D33): they can't type, and they can only call in with the business's
  secret printer address.

How it's built:
- **Permissions:** See orders; Cancel, refund and give orders free; See takings and reports; Edit items, extras, menus
  and recipes; Stock counts, deliveries and sold out; Pair and manage devices; Change settings. Defaults: managers
  everything but the menu; staff orders and stock. Stored in the `access` settings group; paths (`guard.ts`) and
  each action (`guarded(can(...))`, `kitchen(...)` for ones the KDS also uses) check them. The sidebar shows only
  what a person can open, and Today hides takings without reports.
- **KDS:** its cookie is checked only on kitchen paths; `ctx.device` is the KDS when it acts. Its rules apply on
  the server even if someone is also signed in on that tablet. A refund approved by PIN is recorded under the
  approver. Wrong PINs: 5 per KDS in 15 minutes. A locked KDS gets 423 from its API until unlocked (12 hours).
- **Pairing codes:** 6 digits, one open code per kind, used once; 10 wrong codes per address in 10 minutes.

### D44. Test mode is said everywhere, and test orders never count as takings
Built 2026-12-17.

- **Test mode** is the business's Square mode set to test *and* a test (sandbox) connection existing
  (`inTestMode`, pure rule `isTestMode`). The dev simulator (no connection) is not test mode: it shows nothing.
- **A strip on every screen** while it's on: "TEST MODE: no real payments" across the top of the kiosk (splash
  included), above the KDS bar (from `testMode` in `/api/kds/orders`), and on every admin page.
- **Orders remember it:** `orders.test` is set when the order is created in test mode (cash orders too: test mode is
  for training and demos). Reports, the items CSV, the end-of-day cash-up and Today's takings leave test orders out
  (`splitTestOrders`) and say how many were not counted. Admin Orders lists them with a Test badge.
- **Refunds on the KDS ticket:** a card refund Square hasn't settled shows "Refund pending" on the ticket's status
  line (a chip on compact tickets); if the latest refund failed, "Refund failed" in red, until a later refund goes
  through (`refundFlag`).

### D45. Phone (QR) ordering is its own front end
Agreed 2026-12-17. Ordering ahead from a phone (scan a QR on the truck, order, pay with Apple Pay / Google Pay / card,
follow the order live) gets its own customer front end, designed for a phone, not the kiosk scaled down. It shares the
menu, pricing, orders and payments modules; only the screens differ. Designs are being explored in the design lab
(`/lab/phone/`).

### D46. The Console: platform admin on its own subdomain, platform data without `tenant_id`
Agreed 2026-12-17 (issue #12). Running Hatch itself (businesses, health, support access, later plans and billing)
happens in the **Console** at `console.<domain>` (dev: `console.localhost:4380`), served by the same Worker: one repo,
one deploy. `console` is a reserved subdomain like `auth`; its pages live in `src/pages/console/` and the middleware
serves them from the root of that address, so business addresses never reach them. Only platform users (role
`platform`, no business) sign in there; its session is separate from any business's (cookies are per host).
Console queries work across businesses, so they take the database rather than a business's `Ctx`
(`src/modules/console/`); tables that belong to the platform rather than a business (plans, the platform
team, platform settings) carry no `tenant_id`. This is the one exception to the tenancy rule, and only
Console code reads them. The Console is core: someone self-hosting several trucks needs it too; plans
and billing inside it are hidden while billing is off (D55). A business's status (trial,
active, paused, cancelled) is a label in the Console for now; real effects come with billing.
Console pages handle their own form posts (as the sign-in page does) rather than Astro Actions: actions are
business-scoped and aren't served on the Console address. A new business gets its owner by an **invite link**
(`/welcome?token=…` on its own address, 7 days, used once, only a hash stored), copied from the Console and sent by
hand until email sending exists.
**Support access:** platform users no longer sign in on a business's own login page. They open a business from the
Console, which puts a one-time ticket in KV (60 seconds, like the KDS's socket tickets) and redirects to
`<slug>.<domain>/support/enter`; that page deletes the ticket and starts a new session on the business's address (cookies
stay per host) holding the user, the business and the start time. A platform user counts as signed in there only for
that business and for at most 4 hours; Leave or sign out ends it. The admin shows a banner throughout. **Nothing about
a visit is recorded** and the owner isn't asked first (the owner's call, 2026-12-17: no legal need, as far as we know;
revisit if support staff get Console access).
**Health and problems:** failures that don't stop anyone (a Square refresh, a print job that couldn't be queued, a
broadcast to the screens, a crashed request, a failed cron job) go through `reportProblem`, which still writes to the
Worker log and also keeps a row in `problems` (business id when known, never what a customer typed; 30 days). The
Console's Health page shows every business worst first, reusing the device summary from the owner's Today page
(`devicesAtAGlance`), so both always agree, plus Square's connection, problems in the last 24 hours, the last order
and when the scheduled job last ran (a KV key it writes each run). No alerts yet: email for serious problems comes
later (agreed 2026-12-17).

### D47. KDS redesign: card tickets in Public Sans, neutral greys, red only when late (Ready strip since removed)
Chosen in the design lab (2026-12-18) from a review of the current KDS and a mixer of 10 fonts × 10 colour schemes ×
10 layouts: **Public Sans** with a monospace for times, prices and quantities (JetBrains Mono, since **Roboto Mono**: the
timer's font, round 4), **neutral greys** (white tickets on
light grey by day and on near-black at night, as on the legacy KDS; no warm tints) and **card tickets**. The fonts are stored in the app
(`src/assets/fonts/`, Latin subset, variable weights, about 58 KB, SIL Open Font Licence) rather than loaded from Google,
through Astro's Fonts API (`fonts` in `astro.config.mjs`, `<Font />` in the Screen layout), which serves them from our origin,
preloads them and adds fallbacks sized to match,
so a truck on a weak signal still sees them. They are scoped to the KDS for now; the design system (#4) decides the rest.
- **Status colour on the header:** the whole ticket header is the order status's colour (the business's own, as on the
  legacy KDS; the owner preferred it to a small dot, 2026-12-18). The timer is a light tint of the header colour; a late order
  says "Late" in words beside its number (Settings → Kitchen display, default 10 minutes), not by a colour to learn.
- **Extras the kitchen way:** default choices are left off ("Regular" crust), removals ("No onion") are red, paid
  add-ons read "+ Bacon", other choices as they are. Order lines now snapshot whether each extra was a default
  (`order_line_modifiers.is_default`); orders saved before this show every extra, as before.
- **Tap the header for the menu** (status, reprint, cancel, refund, free): no ••• button.
- **Footer** (lab footer rounds, no. 12, owner, 2026-12-18): a grey tray with the item count and payment (moved down from
  the header, a check before bagging) and the next step on a white button with a dot in the colour the ticket turns next.
  The money line reads "Total: £16.00" (cash too, so "Cash due" is only on the cash strip); free and refunded orders say so.
  The timer is in Roboto Mono (round 4), stored in the app; it replaced JetBrains Mono everywhere on the KDS.
- **"Cash taken"** on the cash strip, so it no longer reads like the "Collected" status button.
- ~~**Ready strip**~~ (removed 2026-12-21, #31): an order at the last open status shrank to its number in a strip above
  the board. Removed, like the old system's KDS, which had no ready step: Collected takes an order off the board after
  the hide delay, and new businesses start with New → Preparing → Collected. A business can still add a ready status;
  it shows as a normal ticket.
- **Day or night:** setting (night by default, day, or automatic at the kiosk's night times); each screen can switch
  from its menu ("Dark screen").
- **Portrait:** the bar wraps with the tabs on their own row, and tickets fill two columns down the screen.

### D48. Content Security Policy on every page (Astro's `security.csp`)
Hatch takes payments and shows customer names typed at a kiosk, so a script slipped into a page must not run. Astro 7
builds the policy itself (`security.csp` in `astro.config.mjs`, 2026-12-18): each page's response carries a
`Content-Security-Policy` header listing the hashes of the scripts and styles Astro built, and nothing else runs.
- **Allowed on purpose:** inline `style=""` attributes (`style-src-attr 'unsafe-inline'`), because the KDS and kiosk
  colour tickets and items with them. Styles can't run code, so this keeps the protection that matters.
- **Rules for new code:** no `onclick=""` or other inline handlers (use a listener and a `data-` attribute), no
  `<script is:inline>` (set what it would have set from the server, as the kiosk's `data-theme` on `<html>`), no
  `javascript:` links. Scripts from other sites (Square's Web Payments SDK, for QR ordering) need adding to
  `scriptDirective.resources` when they arrive.
- **Checking:** the policy isn't active under `astro dev`. After touching scripts, build and run `astro preview`, then
  load the screens and watch the console for "Refused to…".

### D49. Payment providers behind one interface, with capability levels; Square is the first
The owner wants Hatch to take payments through more than Square eventually, the way WooCommerce gateways each say what
they `support` (2026-12-18). D33 said providers would make that possible, but the payments code called Square's API
directly and stored `square_*` ids. Now:
- **A provider** (`src/providers/payments/<id>/`) is an account Hatch connects to. It implements `PaymentProvider`
  (`src/providers/payments/types.ts`): how a business connects (OAuth sign-in or pasted key), card machine checkouts,
  refunds, pairing, device health and webhooks, each turned into Hatch's own shapes (a checkout is pending, completed or
  cancelled; a refund pending, completed or failed). Core never sees a provider's own field names or errors.
- **Capabilities** say what a provider can do, and core and the screens follow them instead of assuming Square.
  Card machines come in three levels:
  **full** (Hatch sends the amount, a webhook says it's paid, refunds by API: Square Terminal),
  **partial** (Hatch sends the amount but has to keep asking; refunds may be by hand) and
  **standalone** (staff key the amount into any card machine and tap Paid, like cash: no API at all).
  Hatch already polls when a webhook is slow, so partial needs nothing new.
- **Storage is neutral:** payments record their `provider` and `provider_checkout_id` / `provider_payment_id`; refunds
  `provider_refund_id`. The development simulator is provider `simulator`, not an id prefix.
- **Routes:** a provider's webhook and OAuth return are `/api/payments/<provider>/webhook` and `/oauth/callback`. Square's
  dashboard still has the old `/api/square/...` addresses registered, so those stay as aliases.
- **Several at once** (owner, 2026-12-18): Settings → Payments lists the card providers connected (each with a live and a
  test-mode connection) and, under "Connect a card provider", the ones Hatch has that aren't, with what each can do.
  One is **in use for card payments** (`payments.cardProvider`, set by "Use for card payments"; the first connected
  until chosen): new card machines pair with it. Each card machine and payment keeps its own provider, so switching
  never breaks a paired machine or a refund. Connections are unique per brand, provider and mode.
- **Optional abilities:** a provider has only the abilities its capabilities say (sign-in, checkouts, refunds, pairing,
  health, webhooks); core reaches each through `need()`, which says plainly when one is missing.
- **Standalone card machine** (2026-12-19, #10): a provider with no account (`standalone`). Choosing it in Settings →
  Payments needs no connection, and its machines are just added (Devices → Add a standalone card machine) and are
  ready at once, in live and test mode alike. At the kiosk it works **like cash**: the order goes to the kitchen at
  once as **card due** (payment state `awaiting_card`), the kiosk says to pay by card at the window, and staff tap
  **Card paid** on the KDS ticket or the admin order. Receipts say CARD DUE; reports and Today show card still to
  take. Refunds are recorded in Hatch without a provider and staff are told to refund on the machine.
- **Adding a card machine:** Devices and the KDS offer one way in per provider Hatch has ("Pair a Square card
  machine", "Add a standalone card machine"); each machine keeps its provider.
- **No Square names in core:** the payments setting is `mode` (live or test; migration 0019 renamed `squareMode`),
  the token key is read in core (the secret is still `SQUARE_TOKEN_KEY`, so servers need no change), the Console
  shows Card payments for the provider in use, and a provider can offer its own test-token hint.
- **Not yet:** a second real provider when a client needs one, and whether the development simulator becomes a
  provider. Plan in `docs/providers.md`. Square stays the only real provider with an account until a decision adds
  another.

### D50. AI settings live in the Console: a default model per task, and per business AI on or off with overrides
(Whether a business has AI is the `ai` feature since D58.)
Agreed 2026-12-18 (issues #11, #12). AI is a paid add-on, so whether a business has it and which models it uses are
set only in the Console; the business's own admin can't see or change them. The tasks, models and features are a
catalogue in code (`src/modules/ai/catalogue.ts`): image editing has the four models chosen in `docs/ai-photos.md`
(FLUX.2 max, FLUX 3.1, Nano Banana 2, Nano Banana 3, each with its Cloudflare AI Gateway id), and Menu photos is the
first feature. The Console's AI page sets a **default model per task** (stored in `platform_settings`, a key/value
table with no `tenant_id`, per D46); FLUX.2 max is the starting default. Each business has a row in `business_ai`:
AI on or off (no row means off), and per feature on or off plus an optional model of its own. A feature with nothing
saved is on whenever AI is, on the platform default, so changing a default moves every business that hasn't been
given its own model; a saved model that later leaves the catalogue falls back to the default. The app asks one
question, `aiFeature(ctx, featureId)`: the model to use, or null when AI or that feature is off, and a feature that
gets null stays out of sight. Not yet: usage, allowances and costs (each generation will record business, feature,
model and cost), plans and billing (#5), and the photo feature itself (#11).

### D51. Platform settings in the Console: a notice to every business, and what new businesses start with
Agreed 2026-12-18 (issue #12). The Console's Settings page holds two platform settings, stored in `platform_settings`
(D46), which moves to its own `platform` module (`src/modules/platform/`); the ai module keeps its `ai.defaults` key
there. **The notice:** one message, on or off, with an optional start and end (typed in UK time, stored UTC). It shows
as a strip across every business's admin and kitchen display (the KDS picks it up within two minutes), never on the
kiosk: it's for owners and staff, not customers. **New businesses:** the order statuses, reasons, VAT rates and
business-wide settings (business day, kiosk, kitchen display, receipts, stock; not payments or staff access) a business
starts with. Hatch's own values (`tenancy/defaults.ts`, each setting's default) apply until the Console changes a
part, and "Use Hatch's defaults" puts it back. They're **copied when a business is added**, not read live: changing
them never changes a business that already exists, which owns its settings from then on. Starting settings are stored
and copied as only the fields that differ from Hatch's defaults, so later changes to Hatch's own defaults still reach
those fields. Not in this: the email provider (open question 4; it comes with email alerts).
### D52. AI menu photos: third-party models through Cloudflare's AI Gateway, a photo check first, finishing in the browser
Agreed 2026-12-18 (issue #11; settings in D50). **Models:** the four image models (Black Forest Labs, Google) are
other companies' services, called through **Cloudflare's AI Gateway REST API** (`/ai/run`) with one account token
(`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AI_TOKEN`; `AI_GATEWAY` names the gateway). Cloudflare hosts the route and bills
them ("unified billing"), so there's no new platform, account or SDK: plain `fetch` (`src/modules/ai/gateway.ts`).
Only the photo (as a data URI) and a fixed prompt are sent; nothing about the business or its customers.
**Photo check:** before every enhance, a cheap Cloudflare vision model (Llama 4 Scout, right on 12 of 13 test photos)
says whether it's food, whether the food runs off the edges (close-up prompt) and whether it's blurry; the size is
read in code (shorter side under 600 px is turned away). Turned-away photos cost only the check. A failed check
doesn't block: the studio prompt is used. **Finishing** (trim to the food, scale and centre at 80 %, pure white
background, clear transparent haze) happens **in the browser** on a canvas before the result is saved: Workers have no
image library, and this needs no new dependency or Cloudflare Images. **Approval:** a result waits in R2 until staff
choose "Use this photo" or "Keep my photo"; using one keeps the staff's own photo in `items.original_image_key`, and
"Restore original photo" puts it back. Enhancing always starts from the staff's own photo. Uploading a new photo drops
both. Unchosen results are discarded by the cron after a day. **Costs:** every run is a row in `ai_generations`
(business, feature, model, subject, prompt, outcome, gateway log ids); the cron fills `cost_micros` (millionths of a
US dollar, as the gateway bills) from the gateway's logs. The photo check runs on Workers AI outside the gateway, so its
cost (well under a penny) isn't recorded. **Core, not a plugin:** `docs/features.md` once listed this as plugin
`menu-images`; D50 put AI in core, turned on per business in the Console, and the feature follows it (`aiFeature`).
Not yet: option (modifier) photos, the "warm" style, upscaling small photos, allowances and billing (#5).

### D53. Pay at the window: one "due" state; staff record how it was paid
Agreed 2026-12-19 (issue #1). The kiosk's "Pay cash at the window" becomes **Pay at the window**. It shows when cash
is taken, or when the kiosk's card machine can't take card (none assigned, paused or offline) and **Take cards at the
window when a card machine is down** is on (Settings → Payments, on by default): the customer pays by card on a phone
or another machine. The rules are one pure function (`src/modules/payments/window.ts`) used by both the kiosk page and
checkout, so the screen and the server agree. The order goes to the kitchen at once in a new payment state,
**`awaiting_payment`** ("Due"); no payment is recorded until staff tap **Card** or **Cash** on the KDS ticket (or "Paid
by card" / "Paid in cash" in the admin, with an optional reference), because the customer chooses at the window. A
card taken that way is its own tender, **`card_elsewhere`** ("Card (other device)"), so reports show it apart from card
machine and cash takings and it reconciles with the provider's own figures. Its refunds are recorded in Hatch and
staff are told to refund where the card was taken. Orders from before keep `awaiting_cash`; a standalone card
machine keeps `awaiting_card` (D49), since the customer chose card at the kiosk.

### D54. Pause, unpause and close from the admin too; one busy switch
*The Busy switch was removed on 2026-12-29 (D93).*

Agreed 2026-12-19 (issue #8). Today in the admin has, for each brand, **Pause** (for the pause length from Settings,
another length, or until resumed), **Unpause** (or **Cancel pausing** while a customer is finishing, D42) and **Close**,
for owners and anyone who may change settings. They are the KDS's own actions with the same rules, so a customer
mid-order still finishes. **Opening stays on the KDS:** it means choosing where you're trading and the cash float, at
the truck, and opening from afar could take orders with nobody there. Closing from the admin records no counted cash
(that's entered on the KDS or in the end-of-day report). **Busy** becomes a switch on the KDS bar and on Today: on
shows the busy message on every kiosk, off goes back to normal. It is one business-wide setting (`busyStatus`), so
Today shows one switch rather than one per brand, and switching it clears a busy level set for the current location so
the switch always wins. "Quiet" stays a choice in Settings.

### D55. Everything in core; the Console decides what each business gets
Agreed 2026-12-19 (issue #5), replacing D12. There is no plugin system: every feature is built into core, including
ones only some trucks want (order tracker, waiting time, suggestions, billing). What a business can use is decided in
the Console, per business (the way AI is switched on today, D50), and owners switch on what they've been given, so
not every business gets every feature. Why: plugins mean an extension API, hooks in every screen and a second way of
building things, for features that so far fit fine in core. Building them as a plugin later would mean adding hooks
then; that cost is accepted. Cloud-only code (outside the open-source repo) isn't needed for now; if it is, it gets
its own decision. The old design is kept in `docs/archive/plugins.md`.

### D56. A public demo instead of a trial; free sign-up; fees start when going live
Agreed 2026-12-19 (issues #21, #22). Fees scale with what a truck takes, so a trial of the core service would mean
little. Instead: a public demo with a made-up truck and simulated payments, reset nightly, to show what Hatch does;
then anyone can sign up free and set everything up on simulated payments. Fees start when a business connects a
card provider and takes real money. Idle sign-ups cost little (a few rows) and are tidied away later. No general
setup fee; hardware and hands-on onboarding are charged for. How charging works beyond that is open (#23).


### D57. The fee scales with takings, invoiced monthly, paid by card in the admin
Agreed 2026-12-19 (#23). Hatch's fee is a percentage of what a business takes, never a flat price: it scales with
the business. Hatch works it out from the business's own orders and invoices it monthly (taking it through the card
provider instead only where the provider allows, D10). The owner pays the invoice by card from their own admin. The
card is entered on the payment service's hosted page, never in a Hatch form, and **no card is kept on file**, so
Hatch never holds card data. Which payment service collects invoice payments is still open (#23).

### D58. Optional features are given per business in the Console
Agreed 2026-12-19 (issue #5). A list of optional features lives in code (`src/modules/features/catalogue.ts`):
stock tracking and AI to start; anything not on it every business has. The Console gives a business a feature
(`business_features`, optionally until a date, inclusive, London time), and new businesses start with the features
chosen under Settings → New businesses (none unless chosen). The app asks one question, `hasFeature(ctx, id)`, read
once per request; a feature a business hasn't got is out of sight (no menu entry, no fields, its pages redirect),
which keeps a standard business's Hatch simple. There is no second switch for the owner: a feature that needs one
has its own setting. Owners don't see features they haven't got (for now; "packages you can buy" comes later, #26).
**AI's on/off (D50) is now the `ai` feature**; the per-feature models stay in `business_ai`. **Without stock
tracking** the Stock page, recipes, counts, "Put stock back" and low-stock warnings disappear and nothing is
counted (everything is unlimited); sold-out switches stay, as every truck needs them. Businesses that existed before
kept stock tracking, and AI where it was on. Not yet: plans (which features each includes) and billing (#23, #26).

### D59. Waiting time: a starting time plus a little per order waiting
Agreed 2026-12-19 (issue #16). The kiosk can show an estimated wait ("About 10–15 minutes") on the welcome screen,
above the menu and with the order number. The estimate is **a starting time plus a per-order time for each order
already waiting** (placed, not yet at the ready status or later; the ready status is the last one before a closed
one, as on the KDS). Replaying a legacy truck's real orders (analysed outside the repo; no figures recorded) showed
the queue is what drives the wait: this beat one fixed time and a recent average, and a queue-over-finishing-rate
formula did worst. Where the numbers come from (Settings → Kiosk → Waiting time): the staff's two numbers, or learned: a nightly
job (3am London) fits the two numbers to the brand's last four weeks of finished real orders (least squares, rounded
to half minutes) into `wait_models`, falling back to the staff's numbers until there are enough orders. Shown as a
5-minute band so it doesn't jump with every order. Kept live without exposing orders: the hub echoes each staff-only
`order.changed` to public sockets as `queue.changed` (brand id only), and kiosks fetch the words from
`/api/kiosk/wait`. **The busy badge** (merged from #27): one line on the welcome screen and above the menu, green when
quiet, amber when steady, red when busy, the level coming from the estimate (quiet below one number of minutes, busy
from another, settings). Each level has an editable bold headline ("We’re quiet!") followed by "You should have your
order in about 10–15 minutes."; without the waiting time, just the headline. Shown always, when steady or busy, only
when busy, or never (the default). The order number screen says "Ready in about…". **The Busy switch (D54) overrides
it:** red, its own headline ("We’re busier than usual."), no time, whatever the setting. The old Quiet / Normal / Busy
setting is gone: the level works itself out. Later: the receipt and QR ordering, and a replay check on Hatch's own
orders.

### D60. Kiosk languages: English-keyed words, owners translate their menu once per wording
The kiosk can switch to Polish, Spanish or French (#18), for customers who'd rather not order in English. It's an
optional feature (D58): the Console gives it, the owner picks the languages in Settings → Kiosk.
- **Hatch's own words** live in one dictionary keyed by the English (`src/modules/kiosk/words.ts`), with templates for
  numbers and names ("Up to {n}", "Contains {name}") and plural forms (Polish has three). The kiosk is still written in
  English; marked text and what its script writes go through `translate()`, so anything not in the dictionary (an
  owner's own message) stays as written, and Hatch's default messages translate until the owner changes them.
  Allergen names follow each language's official food-labelling wording (EU 1169/2011, Annex II). The translations
  were written for Hatch, not by native speakers: a native check of each language is still to do.
- **The menu** is translated by the owner on one **Translations** page (Menu → Translations): every dish, description,
  size, section, extras list and extra, once each, a box per language. Stored by the English wording
  (`menu_translations`), so "Single" or "No onion" is translated once wherever it appears; renaming a dish leaves the
  new name in English until translated. A blank box shows the English. Later (#32), with the AI feature, AI can suggest the
  blanks for the owner to check (they still type or approve them; nothing is translated behind their back).
- **Switching** happens in the browser, without a reload, so the basket survives; the language goes back to English for
  the next customer (order placed, Start again, timed out). Orders, the KDS and receipts stay in English.

### D61. Sales: a sale price per size, priced once in the menu loader
Owners put a dish on sale (#19) by giving one or more of its sizes a **sale price**, with an optional **end** (date and
time, London) on the dish; with no end it stays on sale until the sale prices are cleared. After the end the usual
prices come back by themselves, and the owner's sale prices stay for next time.
- **Priced in one place.** The menu loader (`loadBrandMenu`) swaps in the sale price while the sale is on, so the kiosk
  shows and checkout charges the same amount, and the order snapshot records what was paid. Rules in
  `src/modules/catalogue/sale.ts`. A sale price must be below the usual price.
- **Sale is a price, not a label.** The old "Sale!" badge is gone (migration 0025 clears it): a dish shows Sale only
  when it really is cheaper. Badges are now New and Popular.
- **On the kiosk** (lab round "sales and dish labels", option 1): dishes on sale lead the menu in a **Deals** section
  above Popular; Sale and New are flags on the photo; the price shows the usual one struck through; a red line says the
  saving ("Save £1.50", "Save up to £2.00" when sizes differ) and the end when it's later today ("ends 3pm"). Dietary
  labels moved from the photo to green words under the description, so a dish can show all of them.
- **A sale ending mid-order is honoured.** Checkout prices sales as of 30 minutes ago (`SALE_GRACE_MS`), so a customer
  who saw the sale price pays it; nothing comes from the browser. At the end the kiosk switches to the usual prices
  once nobody is ordering (straight away if idle, else after Start again, the order or the time-out).

### D62. Billing: what the fee counts, the minimum, VAT and monthly invoices
Agreed 2026-12-19 (#26), building on D57. Hatch bills a business only once switched on for it in the Console (fee,
optional monthly minimum, billing from), so self-hosted installs charge nothing.
- **The fee counts everything taken through Hatch**: every paid order, card and cash at the window alike, after
  refunds (the reports' net takings). Test orders (D44) and tips are left out.
- **An optional monthly minimum per business**, none by default: a full month whose fee comes to less is topped up to
  it. The month billing starts is a part month and never topped up.
- **VAT** is one platform setting, Hatch's VAT rate (0 until Hatch is VAT registered); invoices show fee, top-up, VAT
  and total. Who invoices are from (name, address, VAT number) is a platform setting too, kept in the database.
- **Invoices** are issued by a scheduled job early on the 1st for the month before, one per business and month, due in
  14 days, numbered in one sequence across Hatch (HATCH-000001). Every figure and both names are copied onto the
  invoice when issued. Rules in `src/modules/billing/rules.ts`.
- **Owners see Billing** in their admin: the fee so far this month, their invoices (printable), their extras and AI
  photos this month. **Paying online waits for #23** (which payment service collects invoices); until then the Console
  marks an invoice paid (with a note) or cancels it. Overdue warnings and suspension come with #23.

**Added 2026-12-22 (#48, B6, audit #25 question 8).** An invoice goes out **two hours after the business's own day
turns** into the new month (its "Business day starts at"), not at midnight, so a late-night shift and a late card
payment count in the right month. **A refund made after an invoice is credited on the next one**: takings count
refunds when the money left (D71). **A paused business pays no minimum**, only its share of what it took. **A voided
invoice is issued again** by the next run, with a new number (one invoice per business and month, voided ones aside).

### D63. The back office's own look; Bootstrap removed
Agreed 2026-12-19 (#28), replacing D25. The admin and the Console share one stylesheet, `src/styles/admin.css`,
with no CSS framework; the `bootstrap` dependency is gone. The look was chosen over three lab rounds (eight
directions, then three takes, then details): **calm and neutral**. A sidebar that fades back (grey text, grouped
headings, the current page a white chip in brand orange), an off-white page with white bordered cards, Inter, tighter
corners (8px cards, 6px controls), colour only where it means something (green open, amber soon, red now), and the
brand orange for the main action and the current page. **Day, Night or Auto** (follow the device), switched at the
foot of the sidebar and kept in a cookie (`admin-theme`), so pages load in it without a flash. On a **phone**
the sidebar becomes tabs at the bottom (Today, Orders, Items, More). Icons are inline line drawings
(`AdminIcon.astro`), no icon library. Pages keep their short class names (`.panel`, `.row`, `.btn small`, `.muted`,
`.pill`); the few Bootstrap utility names pages still use are restated at the end of the stylesheet and go as each
screen is redesigned. The kiosk and KDS keep their own styles.


### D64. Phone ordering pays at the window first; an optional feature; a phone never opens trading
Agreed 2026-12-19 (issue #29). Customers scan the QR poster, order on `/order` (lab option 1, "The Pass", D45) and
**pay at the window**: the order goes to the kitchen at once as Due (`awaiting_payment`, D53) on the `qr` channel,
and staff tap Card or Cash as for any window payment. Paying online (Apple Pay, Google Pay, card) waits for a card
provider (#24) and will come behind the provider interface (D49). Phone ordering is an **optional feature** the
Console gives (D58), and the owner switches it on in Settings → Phone ordering, which also has the QR code (our own
encoder, `src/server/qr.ts`: no dependency) and a printable poster. A phone can order only while the truck is
**trading** (a session is open, not paused or closed): unlike the kiosk, it never opens a session itself, since the
poster can be scanned from anywhere. Limits against pranks: at most 2 unpaid orders per phone (remembered in an
http-only cookie, `phone-orders`) and 25 unpaid phone orders per trading session; staff void any that aren't
collected. The order page (`/order/<id>`, its random id the only key) shows the number, the business's order statuses
the customer may see, the wait and what's due, and refreshes itself when the queue moves. Staff see the channel as
"Phone" (`src/modules/orders/channels.ts`); the KDS keeps it under its Click & Collect tab. English only for now; the
kiosk's languages and "Dietary needs?" can follow.

### D65. AI translation suggestions: a Cloudflare text model, suggestions only, the owner saves
Agreed 2026-12-21 (issue #32, after #18 and D60). On the Translations page, a business with both the languages and
AI features (D58) gets **Suggest Polski / Español / Français** for each language with blank boxes. Only the menu's
blank English wordings are sent, 40 to a request, to a **text model through the same AI Gateway token as the photos**
(D52; third-party models are billed by Cloudflare, so no new account or dependency): **Claude Haiku 5.5** by default,
Claude Sonnet 5.5 or Llama 3.3 70B as the alternatives, picked in the Console like the photo model (task `translate`,
feature `menu-translations`). **Model choice** (owner, 2026-12-21, after a side-by-side run of the demo menu in all three
languages): Llama 3.3 70B was first chosen for being on Cloudflare already, but made real mistakes ("hot honey" as
bitter honey, "500ml still" as motionless, English left in place); Sonnet was best; Haiku came close once the prompt was
tightened, at about a tenth of a penny per language and 4 to 8 seconds for the whole menu. Llama 4 Scout failed every
run and isn't offered. **The prompt** translates descriptive dish names but keeps true names (Margherita, Cola,
halloumi), uses the language's own capitalisation, and translates unit words without converting numbers (10 inch →
10 pulgadas, never 25 cm). **Nothing is saved by AI:** suggestions fill only empty boxes, shown in
orange until the owner edits them, and the owner presses Save as before. Each run is a row in `ai_generations`
(subject `menu`, the language as its id), so it appears in the Console's AI usage and its cost is filled in by the cron.
A failed or unreadable answer just leaves the boxes blank with a line saying so.


### D66. Logs: one logger, Cloudflare's Workers Logs for everything, a capped table for the Console
Agreed 2026-12-21 (issue #41; the owner chose "both" after the costs). **The logger** (`src/server/log.ts`):
`log.debug/info/warn/error(message, context?)` from anywhere on the server. Each request (middleware) and scheduled job
runs in a log scope (AsyncLocalStorage, which the Cloudflare adapter turns on), so every line carries the business, area,
request id, source (`GET /kiosk`, a job's name) and who was acting (a user's id and role or a device; never a name or
email) without being passed them. Context is redacted first: secrets, tokens, card numbers, customers' names, emails
and phone numbers; printer keys in paths. **Cloudflare's Workers Logs** gets every line (top-level JSON keys are
searchable), kept 7 days, with traces sampled at 10 % and query strings left out; at our volumes it costs nothing up to
about 100 trucks. **Hatch's `logs` table** keeps what the Console shows, including in local development where Workers
Logs doesn't exist: warnings and errors always (14 days), and everything while a business has **detailed logging** on
(switched on in Console → Logs for an hour; each request then also logs its status and time; kept 3 days), at most 200
lines per request and 200,000 in all (cron job "Clear old log lines"). Problems now carry their request id and link to
its logs. Console → Logs filters by business, level, area, request and words, with a Live view (new lines every 3 s).

**Problems** are grouped by kind (the message without ids and numbers) and split into **faults** (Hatch failed) and
**notices** (it handled something expected, such as a webhook with a bad signature or an error a person was shown).
The Console lists faults unless notices are asked for, and **Dealt with** hides a kind until it happens again. **Report
an issue** (lab round, the owner chose the step-by-step form with the help-style button at the foot of the sidebar):
staff in the admin, or the kitchen display from its menu, say what it's about (admin, kitchen display, kiosk, phone
ordering, printing, an order, a payment, something else), which of today's orders when it's an order or a payment, how
bad it is in that area's own words, what happened and an optional photo. Hatch attaches the page, who sent it and the
request id, and keeps detailed logs on for an hour unless they untick it. Reports are numbered per business (R-1) and
land in Console → Reported issues, where they move from Received to Looking into it to Fixed. Report an issue opens on the business's latest reports and their statuses, with a button for a new one. When it's stopping them working, the confirmation promises a call. The kiosk has
no staff menu yet, so kiosk problems are reported from the admin or the kitchen display.

### D67. The test site: a mode of the one config, resources made by the deploy, the domain from the environment
Agreed 2026-12-21 (issue #43; the owner asked for demo businesses on a test domain). `cloudflare.config.ts` returns
the local setup with no mode and the **test site** with `--mode test`: its own Worker (`hatch-test`), D1 database
and R2 bucket (`hatch-test`, `hatch-test-media`), simulated payments, `workers.dev` off (one address can't name a
business) and a route for every subdomain. **Changed 2026-12-23 (owner):** it first
took named addresses only (`TEST_BUSINESSES`, the Console at `hq.`); now everything goes to the test site, the Console is
at `console.` as everywhere else, and a few exact addresses are kept for a dev machine's tunnel by dashboard routes with
no Worker, so Hatch needs no special names. The site asks search engines to leave it out. No secrets are
declared there (a new Worker can't deploy until every declared secret is set; missing ones read as "not set up"), and
builds leave out the design lab. The database and bucket carry no ids: the
first deploy creates them, so nothing about the account is written in this public repo; likewise the domain comes from
`TEST_DOMAIN` when running a command, and test-mode commands refuse to run without it. The demo seed's passwords are
public, so the test site's demo logins come from `scripts/test-site-seed.ts`, which gives each a new random password,
and the Console's seed is never loaded there. Production will be another mode, made the same way. Steps:
`docs/deploy.md`.

### D68. The dietary filter never guesses "suitable": unset diets, an allergens-checked tick, extras counted
Agreed 2026-12-22 (#46, from the audit #25, B1). The kiosk's "Dietary needs?" (#17) must not show unsafe food as
safe. **Extras:** an extra's diet starts as **not set**, which suits no diet; every existing extra was set to not set
by migration 0031, so staff review them once. (The column's database default stays 'vegan' because changing a default
in SQLite rebuilds the table; Hatch fills in 'unset' on every insert, and the seed and importer set it themselves.)
**Dishes:** a dish has an **Allergens checked** tick, off for every existing dish. While it's off and a customer is
avoiding allergens, the dish is dimmed with "Ask us about allergens"; an empty allergen list alone no longer reads as
"free from". **Extras count:** the filter judges a dish on its own allergens and diet plus its default extras and
anything every option of a required list has in common (`dishForFilter` in `src/modules/catalogue/diet.ts`). Sizes
don't carry allergens for now. **Everywhere, not only the filter** (2026-12-23): a dish with no allergens listed and no tick
says "Ask us about allergens" on the kiosk and the phone; "No declared allergens" is only for a ticked one. The quick-add "+" on a dish the filter marks opens its sheet instead of adding it.

### D69. Service tests run against a real local D1, through Miniflare
Agreed 2026-12-22 (#49, from the audit #25, question 10: "tests first"). Unit tests cover pure code; money and
concurrency bugs live in the services and their SQL, so those now have tests against a real D1. **How:** a test file
named `*.db.test.ts` calls `startTestDb()` (`src/test/d1.ts`), which starts **Miniflare** (Cloudflare's local
simulator, the one the dev server already runs on), applies every migration and the demo seed, and hands back a `Ctx`
for a business. `cloudflare:workers` is replaced in tests by a small stand-in (`src/test/cloudflare-workers.ts`):
`env.DB` is the test's database and live updates to the screens do nothing. A file takes a couple of seconds. They run
with the rest under `npm test`, and in CI. **Dependency:** `miniflare` as a dev dependency, pinned to the version the
Cloudflare adapter already installs, so nothing new is downloaded. **Not Cloudflare's vitest pool**, which the owner
agreed to first: it supports only vitest 4 (Hatch is on 5) and brings a second Wrangler and Miniflare. Miniflare
directly gives the same database with less.

### D70. Phone ordering's limits: Cloudflare's rate-limit binding, an order ceiling, a quiet kitchen stops it
Agreed 2026-12-22 (#47, from the audit #25, question 6). Phone orders are paid at the window, so the poster could be
used to flood a kitchen. **Per address:** Cloudflare's **rate-limit binding** (`PHONE_ORDER_LIMIT`, five phone orders a
minute per business and address); a binding of the platform Hatch already runs on, so no new provider. Tests and a dev
server started before the binding existed simply skip it. **Per order:** the owner sets the most items and the most
money one phone order can have (default 20 items or £150; Settings → Phone ordering), and a bigger order is asked to
come to the hatch. **When:** besides a closed or paused session, phone ordering stops when the brand has kitchen
displays and none has been seen for 10 minutes: the truck has packed up without pressing Close, and nobody would see
the order. (Hatch has no opening hours; the nightly close still ends the day.) The business-wide cap on unpaid phone
orders is checked after the insert (#47). **Not yet:** Turnstile or a rotating code in the QR; revisit if abuse happens.
Settings fields named `…Pence` are typed and shown in pounds.

### D71. What the reports mean: built from money
Agreed 2026-12-22 (#49, A5, audit #25 question 3). Reports didn't reconcile after cancels and refunds, and billing
charges a share of net sales (D62), so: a **sale** is an order that took money and kept some (paid, part refunded,
refunded); an order paid then **cancelled or given free** is neither a sale nor a refund in net sales, though its money
in and out shows under each payment type; money still due that is cancelled gets its own state, **Payment cancelled**
(`payment_cancelled`), and is never a sale; **VAT** is reduced by each refund's share of its order's VAT; and
**refunds count when the money left**: a report's refunds are those made in its period (a shift's, while it was open),
whichever day the order was from, so a cash refund today is in today's cash-up and a closed one never changes. Item
figures stay with the original order. Together: money taken − money given back = net sales. Billing's takings follow
the same rule, so a refund after an invoice is credited on the next one (B6). The VAT treatment should be checked
with whoever does the returns.

### D72. The business day is real; an order waits until it's handed over
Agreed 2026-12-22 (#50, A4 and B4, audit #25 questions 2 and 7). **"Business day starts at"** (default 04:00) now
does what it says: before it, the London clock still counts as the day before. A **trading session owns its business
date** and its run of order numbers: its orders take its date, so a shift that opens at 6pm and trades past midnight
is one day, one run of numbers (they never restart mid-shift) and one cash-up. The night close shuts a session once
its business's own day has turned, and the admin's "today" (Today, Orders, Reports, Devices) follows the same day.
**The waiting time** counts an order as waiting until it reaches a **closed** status (Collected), not "the last open
status": with New, Preparing, Collected that was Preparing, so ten orders on the grill read as no wait. Only orders in
the open session count, so a ticket left from last night doesn't. The nightly learning uses the same rule, so it now
learns time to hand over.

### D73. Before production: live payments by default, sign-in throttled by address
Agreed 2026-12-22 (#52, audit #25 questions 1 and 11). **Payments are live unless a build says otherwise**: only the
dev server, the test site and a local build made with `SIMULATE_PAYMENTS=yes` are simulated (`cloudflare.config.ts`),
and a missing or mistyped setting means live, so production can never take pretend payments. **Sign-in is throttled
by email and address together** (10 wrong passwords in 15 minutes) **and by address alone** (50, any email): someone
guessing from elsewhere locks only themselves out, never the owner. Applies to businesses' sign-in and the Console.
Still to come before production: a **passkey** for platform users (second factor) and squashing the migrations
(docs/deploy.md, Production).

### D74. The address a visitor claims is never believed online
Agreed 2026-12-23 (security review). The host picks the business or the Console, and Cloudflare guards addresses by the
real one, so Hatch must go by the same. `X-Forwarded-Host` and its like were trusted for the dev tunnel, in every build;
now only `astro dev` trusts them (`devTunnel` in `astro.config.mjs`), and the Worker also drops them before Astro sees
the request (`src/server/forwarded.ts`). At Cloudflare: https always, TLS 1.2 or newer, HSTS (30 days to start; longer
once production is settled). On GitHub: Dependabot alerts and security updates, code scanning, and a rule that `main`
can't be deleted or rewritten.

### D75. Security review fixes
Agreed 2026-12-23. Two reviews of what a stranger, a business's own staff and a stolen tablet could do found nothing that
reaches another business's data, changes a price or fakes a payment. What they did find:
- **Guess limits** (`src/server/auth/attempts.ts`): a guess is counted before it is checked, so guesses sent together
  can't slip past. One IPv6 connection (a /64) is one caller. An account takes 100 wrong passwords in 15 minutes from
  everywhere together, but a browser its person has signed in on before isn't held by that, so D73's promise stands:
  a stranger never locks the owner out of their usual browser. Pairing codes count only while one is open (10 an
  address, 300 a business).
- **Giving money back needs the PIN** when the business asks for one, whichever button does it: Refund, or Cancel or
  Free on an order that's been paid (amends D43). Unpaid orders can still be cancelled without one.
- **The printer address** is a secret, so a KDS gets it only when someone opens Add a printer, and Devices can change it
  after a tablet is lost. Changing it stops every printer until the new address is entered on each.
- **Removed, offline or locked KDSs** lose their live connection at once, and a locked one can't run actions.
- **Errors:** people see a plain sentence; problems and logs keep the SQL but never the values sent with it.
- **Text to printers** can't carry control characters.
- **Connecting a card provider** finishes on the business's own address, only for the signed-in person who started it.
- **Browser protections:** no framing by other sites, stated types trusted, signed-in pages never cached.
- **AI:** 200 runs a business a day. **Phone orders:** 20 a minute an address (was 5; queues share a Wi-Fi).
- **GitHub Actions** are pinned to commits and can only read.

Not done: a limit on live-update connections (they carry no order data), and Turnstile for phone orders (D70).

### D76. Customers' names come off orders after 30 days
Agreed 2026-12-23 (UK GDPR: personal data is kept no longer than it's needed). A nightly job empties the name on orders
over 30 days old, and in staff reports about an order (`src/modules/orders/names.ts`). The order stays, with its number,
lines and money, for reports and tax. Print jobs already go after a week (#51). Names aren't sent to card providers.
A database backup (Time Travel) can hold a name for up to 30 days more. Still needed before real customers: a privacy
notice on the ordering pages and a data agreement with each business.

### D77. Passkeys: signing in without a password
Agreed 2026-12-23 (the owner asked for it for business owners as well as the Console; amends D73, which planned a second
step for platform users only). Anyone who signs in can add passkeys on **Your account** (click your name in the sidebar)
and use one instead of their password. No new dependency: WebAuthn with Web Crypto (`src/modules/passkeys/`).
- **A passkey is enough on its own**: it must check the person (fingerprint, face or device PIN), so it is the device
  and the person together. We store only its public key.
- **The password can be turned off** once a passkey works at that address; then the last passkey can't be removed.
- **Each works at one address.** `console.` and every business have their own, so moving to a new domain (#35) means
  adding passkeys again: keep or set a password before a move.
- **Changing how you sign in** needs a sign-in in the last 15 minutes, and signs you out everywhere else. Changing your
  password always asks for the current one. The Console asks for a new sign-in after 12 hours.
- **Locked out** (a lost phone, a forgotten password): an owner sets a new password for their people in Staff and access;
  the Console sends a locked-out owner a new invite link; `node scripts/console-user.ts --reset <email>` resets a Console
  login. Each removes the person's passkeys and signs them out.

### D78. The phone page has the kiosk's dietary filter and languages, and remembers them
Agreed 2026-12-23 (#40; extends D60, D64 and D68). The phone page says "Dietary needs?" as the kiosk does, including
"Ask us about allergens" for a dish whose allergens nobody has checked, which it didn't say before.
- **One rule for both.** `whyNot()` in `src/modules/catalogue/diet.ts` decides why a dish doesn't suit, so the kiosk and
  the phone can't disagree. An open dish on the phone is judged again as extras are picked.
- **The same languages as the kiosk**, from the same settings and dictionary, with the owner's menu translations. The
  switch is the phone's own picker; `src/client/translator.ts` is shared with the kiosk. The order's page follows too.
  Orders, the KDS and receipts stay in English.
- **Remembered on the phone** (unlike the kiosk, which clears for the next customer): language, diet and allergens stay
  in the browser and are never sent to Hatch. A first visit starts in the phone's own language if it's offered.
- **Order statuses** are translated while they keep Hatch's names, looked up as `status:New` so "New" isn't the word for
  a new dish; an owner's own status stays as written.

### D79. Receipts are previewed from the same lines the printer gets
Agreed 2026-12-23 (#53, lab option A). The receipt settings show a sample receipt beside the form, at the paper's real
width, redrawn as settings change and before saving; an order has "View receipt", as it would print now.
- **One layout.** `layOut()` in `src/providers/printers/document.ts` breaks a document into lines for the paper; the Star
  printer code and the preview (`src/client/receipt-svg.ts`) both use it, so line breaks and columns can't differ. A new
  printer make must use it too. Only the lettering differs: the printer has its own font.
- **Receipts now print what the admin promised:** the header and footer from Business details (a header that names the
  business replaces its name further down), item codes, extras indented on every line, "Paid in cash" for cash, and
  "Cancelled" or "Not paid" where they used to say "Paid by card".
- **Item codes are read when printing**, not copied onto the order: they're for the kitchen, not a record of the sale.

### D80. Device trouble is noticed, kept, and shown once
Agreed 2026-12-23 (#45; labs: admin option A, toasts B, shade 1).
- **One row per problem, from start to finish** (`notifications`), kept 30 days. Only while a trading session is open:
  before opening and after closing, devices being off is normal. Devices get 3 minutes to be switched on after opening,
  and a kitchen display counts only once it's been used that session.
- **Silence is noticed by the truck's Durable Object** (`TruckHub`), which already serves its screens: an alarm checks the
  devices every 30 seconds while trading, and at once when a device or ordering changes. One object per business, so two
  checks never race. The 5-minute cron restarts it if it ever stops. A device is silent after 90 seconds, so it's noticed
  within two minutes. A kitchen display's live connection counts as being seen.
- **On the kitchen display:** a card in the gap under the tickets, never on one (over the bar if there's no gap), for 10
  seconds, or 5 for a fix. Then it's only in the list under the bell. Opening the list on one display marks it seen on all.
  A device dropping in and out within 10 minutes stays one row and pops up once. After a lost connection the display
  catches up without popping up what it missed.
- **In the admin:** a Notifications page and an unread count, for those who may see Devices; read is per person.
- Low stock, failed payments and kiosks with no card machine stay in the bell's list only.

### D81. Photo looks: a background and a framing, one choice for the whole menu
Agreed 2026-12-23 (#15; lab option A, then a paid test: `docs/ai-photos.md`, "Looks and framings").
- **Eight backgrounds** (white table, white background, no background, oak table, dark slate, pale stone, at the truck,
  picnic table) **and four framings** (centred, looking up, table setting, from above; close in, to one side and front on
  were dropped the same day: they looked like centred, or weren't wanted). One pair is
  the menu's look, so the menu looks like one set; a single dish can be made differently on its own page. A business that
  hasn't chosen gets a white table, centred: the dish sits on something rather than floating.
- **The model stays the Console's choice**, per business. Nano Banana 3 is the starting default (it was FLUX.2 max); all
  four are still offered, with what the tests found. "No background" is offered only where the model can do it.
- **The photo check is now Claude Haiku 5.5** (was Llama 4 Scout, which missed food erased by a bad background removal).
  It turns away photos that are dark *and* blurry, and says when a framing won't suit a dish: From above is for bowls,
  Looking up isn't for food inside a box or photographed from above. Those are centred, and staff are told why.
- **A repaired cut-out is a guess**, so staff must tick that they've compared the two before using it; the server checks.
- **Example photos are our own** (public domain), never a business's.
- **Every photo made costs money**, so Menu photos has a button on each one; doing them all is a second choice that says how
  many it will make and asks first (owner, 2026-12-23).

### D82. Kitchen display: recorded sounds, and a device bar
Agreed 2026-12-23 (#45, from the labs).
- **Sounds are real recordings**, not made by the browser: a bell tapped twice for a new order (it was a beep), a pan when
  a device is in trouble, a softer pan when it works again. From the Versilian Community Sample Library (public domain,
  CC0 1.0), in `public/sounds/kds/`. The bell goes first if both happen together. A device dropping in and out sounds
  once, like its card (D80). The menu's Sounds switch covers all of them.
- **Device bar:** a slim row along the bottom with every kiosk, card machine, printer and other kitchen display, only as
  wide as it needs to be, on the left. A problem says what's wrong; working devices shrink to icons when it's tight. Tap
  one for the same details and buttons as Devices. On by default; each screen can switch it off in its menu.

### D83. Each dish keeps one AI photo
The owner, 2026-12-23 (#15). Replaces "use it or lose it": a result nobody chose was deleted within a day, and couldn't be
found again once the page was closed.
- **One AI photo per dish**, kept until staff discard it, beside their own. They switch between the two at any time. To
  make another they discard the one that's there, so nobody piles up twenty paid-for versions.
- **It's kept from the moment it's made**, even if they leave the page meanwhile. The browser's finishing (trimming a
  cut-out) is done then, or the next time someone opens the page.
- **"Enhancing…" shows everywhere** (owner, same day): the run is noted before anything is paid for, so a refresh or the other
  page shows it, the photo appears there by itself, and it can't be asked for twice. If they leave, Cloudflare gives the
  work about 30 seconds more; one not back after three minutes is let go, so they can try again.
- **A new photo of the dish** drops the AI one made from the old photo.

### D84. One browser can be a kiosk and a kitchen display
Agreed 2026-12-23 (#56). Showing someone the whole of Hatch on one computer meant unpairing one screen to pair the other.
- **A kiosk's key and a kitchen display's key are kept in separate cookies**, so both stay open side by side. Pairing a
  second kiosk in the same browser still replaces the first. The single cookie from before is still read, so paired
  tablets stay paired.
- **Devices has Open kiosk and Open kitchen display** for anyone who may manage devices: no code, a new tab, and the same
  screen again next time. It's a real screen: its orders reach the kitchen, and a screen PIN still applies.
- **Closing one opened this way is never a problem**: it shows as Closed and raises no alert.

### D85. Time slots limit food, not orders
Agreed with the owner 2026-12-23 (#58; the spec is `docs/time-slots.md`). Phone customers choose when to collect.
- **Each slot takes so much food**, counted in portions per dish, because one order for ten pizzas isn't one order for one.
  The old plugins counted orders.
- **Part of phone ordering**, as an optional feature (D58). Whether kiosk orders use up slots is the owner's setting; a
  kiosk order is never refused because of slots.
- **Pay at the window first**, paying online (#39) straight after.
- **Times are shown as a window** ("18:15 – 18:30") by default; the owner can show one time. The limits, days ahead and the
  cancelling cut-off are the owner's settings too.
- **Customers can cancel** until the kitchen starts their order, or earlier if the owner says so (#59).
- **Each business chooses how slots fill** (owner, same day): share slots (the default), reserve slots, one slot only, or
  count orders for simple menus. A booked order never moves, except by staff.
- **The kitchen gets a strip of slots** along the top and an Upcoming tab; later orders become tickets when it's time to start.
- **The menu says the earliest collection,** with a banner only when times are low or gone.
- **Customers can book from the opening hours** without anyone tapping Open ordering (owner, same day). Pause, Close and
  closed days still stop orders, and staff are warned when there are bookings but nobody has opened. Trucks without time
  slots stay as they are: phones wait for someone to open.
- For a later day, the owner chooses whether to ask for a phone number (agreed 2026-12-24); it's removed with the name after 30 days.

### D86. The kitchen display is never the only way to do something
Agreed with the owner 2026-12-23. Anything staff can do on the kitchen display, someone with the right access can also do in
the admin: a tablet can be flat, broken or at the truck when the owner isn't, and a small truck may not use one.
- **Opening ordering is on Today** (location and cash float, as on the kitchen display), for owners and anyone who may change
  settings, when ordering is closed or phones are waiting for someone to open.
- The same rules apply in both places: one service does the work.
- Ticking off dishes and clearing the screen's own alerts belong to the screen, so they stay there.
- **Printing a receipt again** is on the order, under View receipt. A business with no receipt printer prints it from the
  computer instead.
- Still only on the kitchen display, to add (#38): clearing a printer's queue, and taking an order off the kitchen's screen.

### D87. AI photos can show food in what it's served in
Agreed with the owner 2026-12-23 (#15, from the lab). A pizza photographed on a board is sold in a box.
- **Served in:** as photographed (the default), takeaway box, polystyrene box, plate or pizza box. Picture tiles on the dish,
  just for the photo about to be made.
- **Each category has a default**, on Menu photos: set Pizza to Pizza box once and every new pizza photo follows. Photos
  already made keep theirs.
- **It must be what customers really get**, and the page says so. Containers are plain, with no logo.
- Card boxes for runny food get a note, not a block. A card tray was left out: it made portions look bigger.

### D88. One logo, in Business details
Asked for by the owner 2026-12-23 (#66). The only logo was the receipt's, hidden under Receipts and printing.
- **One upload feeds everything:** the kiosk (menu and welcome screen), phone ordering and its order page, the poster, the
  admin's sidebar, and receipts. Without one, initials show as before.
- **No darkness slider.** Where dark meets light is worked out from the picture, a dark background prints the other way round,
  and Solid or Shaded is picked for you and can be switched.
- A pale, see-through logo is given a dark background, so it shows on white.
- It's the owner's, like the rest of Business details. Whether it prints stays with Receipts and printing (managers too).
- The kiosk's "a different image" choice is gone: it never had an upload.
- A logo uploaded before this only prints; its colour picture was never kept, so it needs choosing once more.

### D89. Collection reminders use the customer's own calendar first
Built 2026-12-24 (#59; the owner chose to offer both the calendar and notifications).
- **A calendar event** with the time, place, what's to pay, a link back and an alert 10, 20, 30 or 45 minutes before. No
  permission, account or message costs, and it works with the page closed. Hatch makes the file itself, no service.
- **Only iPhones open the file themselves;** Android and computers download it (found when the owner tried it). There, Google
  Calendar's own link comes first and the file is the second choice. Google sets the alert time, and a moved order is added again
  as a new event.
- **An event can't change by itself.** When staff move the order, the page says the time has changed and to add it again; it
  has the same id, so calendars that support it update the event instead of adding a second.
- **The menu shows the way back** to this phone's orders still on their way.
- "Offer a collection reminder" is on by default, with the time slot settings.

### D90. Notifications to customers by web push, made with Web Crypto
Built 2026-12-24 (#59; the owner chose to offer them beside the calendar).
- **What:** time to collect, the time changed (when staff move the order), and ready. Only about that order, never adverts. A
  phone asks for each order and is forgotten a day after it.
- **How:** the web's own push, through the phone makers' services (Google, Apple, Mozilla, Microsoft). No account, cost or
  dependency: encryption (RFC 8291) and signing (RFC 8292) use Web Crypto. Hatch only ever sends to those four services.
- **Keys** are made once per server and kept in `platform_settings` (`push.keys`). They can only send to phones that agreed, and
  the database holds those too, so a separate secret would protect nothing. Losing them means customers allow it again.
- **Android asks only for permission; an iPhone must have the page on its Home Screen first** (Apple's rule), so there we show
  how. The Home Screen version has the business's own name and logo, and opens on an order still on its way, or the menu.
- **Ready** needs a status the owner marks "Ready to collect". Existing open statuses with that name, or "Ready", were marked.
- **Timing:** checked every 30 seconds while a business trades, otherwise every 5 minutes.
- **Sending never holds up or fails an order;** a failure is only logged.
- The service worker (`/order/sw.js`) only shows notifications. It keeps no pages, so the menu is always the live one.

### D91. Notifications are given in the Console, and off until then
Owner, 2026-12-29 (#59): not every feature has to be ready on day one, and not every business gets every feature.
- **Customer notifications** (D90) joined the Console's list of features (D58). No business has it until it's given, on the test
  site included. Without it, customers aren't offered notifications, nothing is sent, and its settings are hidden.
- **The calendar reminder** (D89) stays with time slots.
- **Built but not tried on real phones.** That's a job for later, before any business relies on it; it holds nothing else up.

### D92. Orders for later days: from the opening hours, with a phone number if the owner wants one
Built 2026-12-29 (#58), from the choices agreed in D85. How it behaves is in `docs/time-slots.md`.
- **Off until the owner chooses how far ahead,** up to two weeks. Paid at the window, as now, until #39.
- **A phone number is asked for only on a later day's order,** so staff can say if the truck isn't coming. The owner can turn that
  off. It's kept no longer than the name (D76), counted from collection, and isn't shown on the kitchen display, which customers
  may see.
- **Closing or pausing is about today.** Later days have their own stop switch, on the kitchen display and in the admin (D86).
- **Overlapping hours offer nothing,** rather than a guess at where the truck will be.
- **A later order isn't in today's kitchen, counts or stock** until its day.

### D93. No Busy switch; plainer words and settings pages
Owner, 2026-12-29 (#38), from walking through the admin.
- **The Busy switch is gone** from Today and the kitchen display: it competed with Pause. How busy you are is worked out from the
  orders waiting (D59), if the owner shows it, on the kiosk and now the phone page. A stored `busyStatus` is ignored.
- **Pausing and closing** has its own settings page for the messages, and Today shows the message while paused.
- **Phone ordering and Time slots are separate pages.** Slots are an extra: a truck can take phone orders until it pauses or sells
  out, pause as it goes, or only serve slots.
- **"Disable" and "Enable"** replace Take offline, Bring online, Pause card and Resume card. A kiosk whose page was shut is "Not on
  screen", because "Kiosk closed" read like closing for the day.
- **Billing** shows the fee and invoices, not a list of features. Charging for features is parked (#75).

### D94. Opening hours are one week for the business, and Today shows the day as a bar
Owner, 2026-12-29 (#70, #71), choosing from the lab.
- **Opening hours** is its own settings page: one week, each opening with a place (hidden with only one), copied between days,
  with closed days beneath. Hours are still stored per location. They used to be typed as a line of text inside each location.
- **"Archive"** replaces "Stop using" for a location: it isn't offered any more, and past orders, reports and its hours keep it.
- **Today's bar** shows the planned hours, when it was really open, pauses and now. Orders above it are each person's choice,
  remembered on their device (cookie `today-orders`).
- **Changing place while open** moves new orders only. Orders already taken stay with the old place, it stays one shift with one
  cash-up, and the shift's report shows takings by place. Agreed by the owner; may change later.
- **Orders already booked at the old place** aren't changed and those customers aren't told; staff are warned before moving.
  Agreed by the owner; may change later.
- **Pausing asks how long and what customers see,** and keeps the message for next time.
