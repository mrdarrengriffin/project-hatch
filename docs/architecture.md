# Architecture

One Astro 7 app, deployed as a single Cloudflare Worker, serves every tenant (truck business) and every screen.

## Components
| Component | Where it runs | Notes |
|---|---|---|
| Kiosk | Tablet in the truck, full-screen browser | Server-rendered menu; basket in `localStorage` |
| KDS | Tablet in the kitchen | WebSocket to the truck's Durable Object |
| QR ordering | Customer's phone | Same menu/basket code as the kiosk; Square Web Payments |
| Admin | Owner's laptop/phone | Products, extras, categories, sold out, discounts, statuses, devices, staff, reports |
| Worker | Cloudflare | Astro SSR, Actions, API routes, cron handler, compiled-in plugins |
| D1 | Cloudflare | All data, scoped by `tenant_id` |
| KV | Cloudflare | Sessions |
| R2 | Cloudflare | Product images |
| Durable Object `TruckHub` | Cloudflare | One per truck: holds KDS WebSockets (Hibernation API), broadcasts order events |
| Square Terminal | Card machine in the truck | Paired to a tenant via device code |
| Star CloudPRNT printer | Truck | Polls the Worker for jobs over HTTPS |

## Data flows

### Kiosk order (card machine)
1. Customer builds a basket on the kiosk; prices are recalculated server-side at checkout (never trust the client).
2. An Action creates a pending order and a Square Terminal checkout for the paired device.
3. Kiosk shows "pay on the card machine" and waits.
4. Square sends `terminal.checkout.updated` to the webhook route (signature verified). Completed → order paid;
   cancelled/timed out → order cancelled, kiosk told.
5. On paid: allocate the daily order number, write the order snapshot, queue a print job, notify the truck's
   Durable Object, which broadcasts to every connected KDS.

### QR order (customer's phone)
1. Customer scans the truck's QR → `/order` on the truck's subdomain. Ordering can be paused by staff; sold-out
   items are hidden or disabled.
2. Checkout uses the Square Web Payments SDK: Apple Pay, Google Pay or card on the page. The SDK returns a token;
   an Action charges it through Square's Payments API with the platform fee attached.
3. On success: same as kiosk step 5, then redirect to the order page showing the order number large, updating
   live as status changes. Optional email receipt; printable receipt page (save as PDF).

### KDS
- Connects a WebSocket to `TruckHub` for its tenant. Messages: order created, status changed, cancelled/refunded.
- Staff actions (status change, cancel, refund via Square Refunds API, reprint) go through Actions, then broadcast.
- **On every (re)connect the KDS reloads the full list of open orders**, so a dropped connection never loses one.

### Printing (Star CloudPRNT)
- Printer polls `POST /api/cloudprnt` with its MAC/serial; server answers whether a job is ready.
- Printer then `GET`s the job; server returns the receipt as Star Document Markup (or a supported raster/text
  type) and marks it printed on the printer's confirmation.
- Reprint = queue the same order again.

### Cron Triggers
- Expire pending Terminal checkouts and abandoned pending orders.
- Monthly billing (`billing` plugin, only for tenants that have it on): for each tenant, compare platform fees collected via `app_fee_money` with the tenant's
  configured monthly minimum and send a Square invoice for any shortfall.
- Housekeeping (old sessions, print job cleanup).

### Reports
- Server-side SQL over order snapshots: by date range, by location/event, itemised (every item and extra sold,
  quantities, totals, discounts, refunds). Needed e.g. by trucks working events on military bases.
- Output: CSV download and a printable HTML page.

## Multi-tenancy
- One D1 database; every tenant-owned table has `tenant_id`; every query filters by it (wrap in a helper so it
  can't be forgotten).
- Tenant resolved from the subdomain for public screens and from the session for staff.
- Each tenant connects its own Square account via OAuth; tokens stored per tenant (encrypted).
- Roles: owner (everything), staff (KDS, orders, sold out), platform admin (all tenants, billing).

## Offline and 4G
- Trucks run on 4G and lose signal. The card machine needs connectivity anyway, so v1 kiosks **block checkout
  when offline** with a clear message rather than queueing orders.
- Kiosk/KDS should survive reloads: basket in `localStorage`, KDS rebuilds from the server on reconnect,
  WebSocket reconnects with backoff.
- Keep pages light (no framework runtime) so they load fast on weak signal.

## Platform fees
Provided by the `billing` plugin, off by default (self-hosted installs charge nothing).
- Configurable per-channel rates per tenant (e.g. one rate for kiosk/card machine payments, another for QR),
  stored as basis points, applied as `app_fee_money` on each Square payment.
- Configurable monthly minimum per tenant, topped up by the monthly invoice cron.

## Plugins
- Compiled into the Worker from `src/plugins/<id>/`, listed in `hatch.config.ts`; core reaches them only through
  the registry (`src/server/plugins/registry.ts`).
- At each extension point core asks the registry for the handlers of plugins **enabled for the current tenant**
  (`tenant_plugins`), runs them with a tenant-scoped context, and logs and skips any that throw.
- Events fire after the core write succeeds (e.g. after an order is paid and broadcast), so a plugin can never
  undo or block a payment. Only `checkout.validate` can reject, and it runs before payment is requested.
- Detail and examples: `docs/plugins.md`.
