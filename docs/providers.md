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
3. **Devices → Add card machine:** new machines come from the provider in use today; with two connected, choose one
   here, then that provider's pairing (a code on the screen for Square; a list of machines; or just a name for a
   standalone one). Assign it to a kiosk as now.

### Steps
1. ✅ Interface, Square as the first provider, neutral storage and routes (D49). No change on screen.
2. A **standalone card machine** provider: proves the interface against a second, very different case, and lets a truck
   with any card machine use Hatch.
3. ✅ The **card providers** list in Settings → Payments, several connected at once, one in use (D49).
4. A second real provider when a client needs one (check its terminal API, webhooks and refunds against the levels).

## Printers

Already mostly in this shape (D33): core builds a printer-neutral `PrintDocument` (`src/providers/printers/document.ts`)
and the Star CloudPRNT provider lays it out and encodes it. To match payments, a printer provider will declare:
- **How it connects:** it calls in to Hatch (Star CloudPRNT; Epson has an equivalent) or needs a small relay on the
  truck's network.
- **Paper widths**, and whether it does **logos, a buzzer, a cash drawer, cutting**, and **status** (paper out, cover open).
- Then Devices → Add printer picks a make the same way as card machines.
