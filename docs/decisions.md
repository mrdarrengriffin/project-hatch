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
via `app_fee_money`, refunds and reports working the same way.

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
Implemented as the `billing` plugin (D12), off by default. The platform charges a configurable percentage per channel, collected automatically by Square `app_fee_money`,
plus a configurable monthly minimum topped up by invoice. No invoicing for normal months; revenue scales with
usage.

### D11. AGPL-3.0, with a paid hosted service
Open source so trucks and developers can trust and self-host it; AGPL so anyone running a modified copy as a
service must share their changes. Revenue comes from the hosted service (setup, hardware, support, updates), not
from the code. Detail in `docs/hosting-model.md`.

### D12. Build-time plugins, enabled per tenant
Some features only matter to some trucks (order tracker, time slots, platform billing). Workers can't load code
at runtime, so plugins are compiled into the one Worker from `src/plugins/<id>/`, listed in `hatch.config.ts`,
and switched on per tenant in `tenant_plugins` with Zod-validated settings. Extension points are events, filters,
UI slots, routes, cron jobs and own tables. Core never imports a plugin, and a failing plugin never blocks a
payment. This keeps core small and the hosted service's billing out of the open-source core. Detail in
`docs/plugins.md`.
