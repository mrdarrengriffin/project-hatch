# Plugins

> **Replaced by D55 (2026-12-19):** there are no plugins; everything is built into core and the Console decides what each business gets. Kept for history.

**Status: designed, not built (issue #5).** None of the files or tables below exist yet; paths are the plan.

Hatch has a small core (menu, basket, payments, orders, KDS, printing, admin, reports) and **plugins** for
anything a specific truck needs on top: an order tracker, ordering by time slot, platform billing, and so on.

## Model: build-time plugins, enabled per tenant
Cloudflare Workers can't load code at runtime, so plugins are **compiled in**, not installed from an admin page.

- Each plugin will live in `src/plugins/<id>/` with an `index.ts` that exports `definePlugin({...})`.
- `hatch.config.ts` will list the plugins included in a build. Every listed plugin ships in the one Worker.
- Whether a plugin is **on for a tenant** is data: a row in `tenant_plugins` (`tenant_id`, `plugin_id`,
  `enabled`, `settings` JSON). Off by default unless the plugin says otherwise.
- Each plugin declares a Zod `settings` schema. Settings are validated on save and on read; the admin settings
  page for the plugin is generated from the schema.

```ts
// src/plugins/time-slots/index.ts (sketch)
import { definePlugin, z } from '../../modules/plugins/api';

export default definePlugin({
  id: 'time-slots',
  name: 'Order by time slot',
  settings: z.object({
    slotMinutes: z.number().int().min(5),
    ordersPerSlot: z.number().int().min(1),
  }),
  filters: {
    'checkout.validate': async (ctx, checkout) => { /* reject if the chosen slot is full */ },
  },
  slots: {
    'checkout.before_pay': () => import('./SlotPicker.astro'),
  },
  migrations: './migrations',
});
```

```ts
// hatch.config.ts (sketch)
import timeSlots from './src/plugins/time-slots';
import orderTracker from './src/plugins/order-tracker';
import billing from './src/plugins/billing';

export default { plugins: [orderTracker, timeSlots, billing] };
```

## Extension points

| Kind | What it does | Examples |
|---|---|---|
| **Events** | Async handlers run after something happened. Can't change the outcome. | `order.created`, `order.paid`, `order.status_changed`, `order.refunded`, `payment.failed` |
| **Filters** | Run in plugin order, each receives the value and returns a (possibly changed) value. | `basket.price`, `checkout.validate`, `order.number`, `receipt.lines` |
| **UI slots** | Named places in core pages where a plugin renders an `.astro` component. | `kiosk.product.after`, `checkout.before_pay`, `order.status_page`, `admin.nav` |
| **Routes** | Plugin pages under `/p/<id>/`, API routes under `/api/p/<id>/`. | A public order-tracking page |
| **Scheduled jobs** | Handlers run by the Worker's Cron Triggers. | Monthly billing run, clearing old slots |
| **Data** | Own D1 tables via Drizzle, names prefixed with the plugin id, own migrations. | `time_slots_capacity`, `billing_invoices` |
| **Settings** | Zod schema → validated per-tenant settings + generated admin page. | Slot length, fee rates |

Every handler gets a context with the **tenant**, the plugin's validated **settings**, a tenant-scoped DB helper
and a logger. Handlers and slots only run for tenants that have the plugin enabled.

## Rules
- **Core never imports a plugin.** Core calls the registry (planned: `src/modules/plugins/registry.ts`), which is
  built from `hatch.config.ts`.
- **Plugins only use the documented plugin API** (planned: `src/modules/plugins/api.ts`): context, tenant-scoped DB, events,
  filters, slots, Square/printing helpers that core chooses to expose. No reaching into core internals; if a
  plugin needs something, add it to the API.
- **Tenant-aware always.** Every query a plugin makes goes through the tenant-scoped helper.
- **Fail safe.** A plugin error is logged and skipped; it never blocks payment, an order or the KDS. The one
  exception: filters explicitly allowed to reject (`checkout.validate`) can stop a checkout **before** payment
  with a message for the customer.
- **Own your data.** Plugin tables are prefixed with the plugin id; plugins don't write to core tables except
  through the API.
- New extension points are added to core deliberately, documented here, and kept stable.

## Example plugins (sketches)
- **`order-tracker`**: a customer page (`/p/order-tracker/<order>`) and the `order.status_page` slot showing the
  order's status, updated live from the truck's Durable Object; listens to `order.status_changed`.
- **`time-slots`**: customers pick a collection slot at checkout (`checkout.before_pay` slot); a capacity table
  per slot; `checkout.validate` rejects a full slot; slot shown on the KDS ticket and receipt (`receipt.lines`).
- **`billing`**: the hosted service's platform fees. Adds `app_fee_money` per channel through a payment filter,
  runs the monthly-minimum check as a scheduled job, and keeps its own invoice records. **Off by default**, so
  self-hosted installs never charge anything and the hosted service's charging lives outside core.
