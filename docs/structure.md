# Structure: who uses Hatch, where things live, what they're called

Agreed with the owner on 2026-12-16 (design Phase 1, GitHub issue #4). This is the reference for navigation, page
structure and wording; the visual design system builds on it.

## People and screens

| Who | Where | What they need |
|---|---|---|
| Customer | Kiosk; phone (QR poster, pays at the window) | Order in under a minute, never stuck, allergens visible |
| Kitchen staff | Kitchen display (KDS tablet) | Readable at arm's length, one-tap actions, nothing to read twice |
| Owner or manager | Admin (laptop or phone) | Change the menu, see takings, fix problems, without training |
| Platform admin | Console (`console.<domain>`, issue #12, D46, D50) | Set up, support and bill businesses; see every truck's health. Built: Businesses, Health, Scheduled jobs, AI, Settings (sidebar; Scheduled jobs lists each job's last run with Run now; Settings holds the notice to businesses, invoice details and VAT, and what new businesses start with, features included), support access, the features it's given (D58) and billing (fee, minimum, invoices, D62) on a business's page. Later: plans, platform team |

## Admin navigation

```
Today            open/paused/closed with Pause, Unpause and Close; the day as a bar (hours, open, paused, now; orders if
                 switched on); where you're trading, with Change; takings, money due, problems
Orders
Menu             Items · Extras · Menus · Translations (kiosk languages) · Sold out
Stock
Reports
Notifications    What went wrong with devices, and when
Devices          Kiosks · Kitchen displays · Printers · Card machines
Settings         its own page with a sections menu (below)
Billing          owners only, once Hatch bills the business: fee so far, invoices (#26)
[Open kitchen display] [Open kiosk]   buttons in the top bar, not a sidebar group
```

Sold out has a page in the admin and another on the kitchen display, each in its own look.

The kitchen display is never the only way to do something (D86): opening, pausing and closing are on Today too.
Devices are managed from both the admin and the kitchen display (same actions, same rules). Printers: "Add a printer"
lists each make (what it can do, then its own setup steps and address); the printer prints a code that staff accept.

## Settings sections

| Section | Contains | Who |
|---|---|---|
| Business details | Logo (used on every screen and on receipts, D88), name, VAT number, receipt header and footer, when the business day starts | Owner |
| Opening hours | The week, with a place on each opening when there are several; closed days (D94) | Owner |
| Locations | The places the business trades: name, address, order; Archive and Bring back | Owner |
| Payments | Live or test mode, take cash, tipping and receipt prompt on the card machine; card providers (connect Square, or use a standalone card machine) and which one takes card payments | Owner |
| Kiosk | Welcome screen, how busy you are, waiting time, thank you message, what customers are asked, timers | Owner, manager |
| Kitchen display | Sound, prices, tabs, compact tickets, how long finished orders stay | Owner, manager |
| Pausing and closing | How long Pause lasts; what customers see while you're paused or closed | Owner, manager |
| Phone ordering | Switch it on, the QR code and poster, the biggest order (shown when given, D58) | Owner, manager |
| Time slots | An extra on top of phone ordering: collection times and kitchen capacity (needs both features) | Owner, manager |
| Receipts and printing | Layout, whether the logo prints, copies, beeps, cash drawer, print new orders automatically | Owner, manager |
| Order statuses | The steps an order goes through | Owner, manager |
| Cancel and refund reasons | What staff choose from when they cancel, refund, give free or throw stock away | Owner, manager |
| VAT rates | | Owner |
| Staff and access | Staff accounts and roles | Owner |

Every setting has a plain label and one line of help. Settings live in exactly one place:
- **Take cash** is one switch, under Payments (it replaces the kiosk's "Accept cash" and Payments' "Cash accepted").
- **Card** has no switch: a kiosk takes card when it has a card machine paired. Staff can **Disable** a card
  machine (being repaired, say) without unpairing. Kiosks and printers have the same Disable and Enable.
- **Print new orders automatically** is under Receipts and printing (was Kitchen display).
- **Menu on sale** belongs to Menu (was Ordering); messages while paused or closed to Pausing and closing (D93).

## Words

One word per thing on every screen, receipt and report. Code may keep older names; screens may not.

| Use | Instead of |
|---|---|
| Business | account, tenant |
| Item | product |
| Sizes | variations |
| Extras | modifier lists, modifiers, options |
| Menu | catalogue |
| Sold out | unavailable |
| Stock (Ingredients inside it) | inventory, "Ingredients & stock" |
| Shift | trading session, session |
| Open · Paused · Closed | ordering state |
| Cancel | void |
| Refund | |
| Free | comp, complimentary |
| Reason | |
| Order status | status (alone) |
| Kitchen display | KDS (on screen) |
| Kiosk | |
| Card machine | terminal, reader |
| Card provider | Square (when it means any provider), payment provider |
| Due · Cash due · Card due | unpaid, awaiting cash (money still to take at the window) |
| Pay at the window | Pay cash at the window (the kiosk button) |
| Card (other device) | card elsewhere, phone payment (a card taken at the window on a phone or another machine) |
| Cash taken · Card paid | collected (the KDS button once the money is in) |
| Devices | |
| Location | pitch, site |
| Test mode | sandbox (on screen) |

## Still to decide

- Competitor review before the visual design work: this page was a first draft, and its layout and names may change.
- Plans and add-ons (issue #5): an Add-ons area for owners, and plans managed in the Console (issue #12).
