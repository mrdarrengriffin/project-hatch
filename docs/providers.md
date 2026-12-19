# Providers: payments, card machines and printers

How Hatch talks to outside payment services and hardware without core knowing which one (D33, D49). Core (orders,
kiosk, KDS, admin) asks for "take £12.40 on this card machine" or "print this document"; a provider does it.

## Payments

Three separate ideas:

| Idea | What it is | Examples |
|---|---|---|
| **Provider** | An account Hatch connects to, with the business's own credentials | Square; later SumUp, Stripe, Dojo… |
| **Way of paying** | What the customer does (`tender`) | Card on a machine, card or wallet on their phone, cash |
| **Device** | A card machine (or printer), always belonging to a provider | A Square Terminal |

### The interface (`src/providers/payments/types.ts`)

A provider has an `id`, a `name` and `capabilities`, and implements what those capabilities promise:

- **Connecting:** `connect: 'oauth' | 'api_key' | 'none'`. OAuth providers give an authorise address, swap the code for
  tokens, refresh and revoke them; Hatch stores tokens encrypted (`payment_connections`, one live and one test per brand).
- **Card machine checkouts:** start, check, cancel. Results come back as Hatch's own `CheckoutResult` (pending,
  completed with the provider's payment id and any tip, or cancelled).
- **Refunds:** start and check, as `RefundResult` (pending, completed, failed).
- **Pairing:** a code typed on the machine, picking from the account's machines, or none (standalone).
- **Health:** battery, connection and online status, if the provider reports it (`CardMachineHealth`).
- **Webhooks:** the provider checks the signature and turns its events into `ProviderEvent`s
  (checkout updated, refund updated, machine paired, access revoked); core applies them.
- **Test mode:** whether it has a sandbox, and its simulated card machines.

### Capability levels for card machines

| Level | Starting a payment | Knowing it's paid | Refunds | Example |
|---|---|---|---|---|
| **Full** | Hatch sends the amount | Webhook (polling as backup) | API | Square Terminal |
| **Partial** | Hatch sends the amount | Hatch keeps asking | API or by hand | Services without webhooks |
| **Standalone** | Staff key it into the machine | Staff tap Paid | By hand on the machine | Any card machine |

Screens follow the capabilities: no Cancel on the kiosk if the machine can't cancel, no health line if there's none,
"Refund it on your card machine" instead of a refund button if refunds are by hand.

### Admin flow

1. ✅ **Settings → Payments → Card providers:** the connected ones (live and test mode each), one marked **in use for
   card payments**; under **Connect a card provider**, the ones not yet connected with what each can do (labels from
   its capabilities, `src/providers/payments/describe.ts`).
2. ✅ **Connect:** the provider's sign-in (OAuth, `/admin/settings/payments/connect/<provider>`), then choose the
   account's location. A pasted key for `api_key` providers when one arrives.
3. ✅ **Devices → Card machines** (and the KDS): one button per provider Hatch has, then that provider's way in (a
   code on the screen for Square, a simulated machine in test mode; just added for a standalone one). Assign it to a
   kiosk as now. Each machine keeps its provider.
4. ✅ **Standalone at the kiosk:** like cash. The order goes to the kitchen as **card due**, the kiosk says to pay by
   card at the window, staff tap **Card paid**; refunds are recorded in Hatch and done on the machine (D49).

### Steps
1. ✅ Interface, Square as the first provider, neutral storage and routes (D49). No change on screen.
2. ✅ A **standalone card machine** provider: proves the interface against a second, very different case, and lets a
   truck with any card machine use Hatch (D49, #10).
3. ✅ The **card providers** list in Settings → Payments, several connected at once, one in use (D49).
4. A second real provider when a client needs one (check its terminal API, webhooks and refunds against the levels).

## Printers

Built (#14, D33), in the same shape as payments. Core builds a printer-neutral `PrintDocument`
(`src/providers/printers/document.ts`); a printer provider (`src/providers/printers/<id>/`, interface in `types.ts`,
list in `index.ts`) declares:
- **Capabilities:** how it connects (the printer calls Hatch, as Star CloudPRNT does; Hatch sends to it; or a relay on
  the truck's network), paper widths, logo, buzzer, cash drawer, cut, status (paper out, cover open), and how a new
  printer joins (it prints a code staff accept on the KDS).
- **Setup:** how staff set up one of its printers, as a kind each make declares. Today the only kind is `address`
  (the printer calls Hatch: numbered steps, then the business's address for that make). A make that works
  differently brings its own kind with its provider, e.g. an account to sign in to and choose printers from (as card
  providers do), or a relay to install on the truck's network, and Add a printer shows it.
- **`describe`:** what the printer reported, in neutral words (model, firmware, paper width, characters a line,
  accessories, problem). Core never reads the provider's own fields in `devices.info`; rows without
  `printerProvider` are Star's.
- **`handle`:** its own protocol at `/api/printers/<provider>/<printer key>`, calling core's hooks (a printer checked
  in, take its job, finish a job). Core keeps the printer key, pairing slips and the queue. Star's first address,
  `/api/cloudprnt/<printer key>`, stays for printers already set up.

Star CloudPRNT is the only provider. **Add a printer** (admin Devices → Printers, and the KDS) lists every make with
what it can do and its setup; the admin picks a make from a list.
