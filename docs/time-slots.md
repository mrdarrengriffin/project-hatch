# Order time slots

The spec for choosing a collection time (#58, D85). Reference: the owner's two WordPress plugins (2021 and 2022), read
2026-12-23. **Agreed** says the owner has said yes; **Proposed** is the plan unless the design lab changes it.

## In short
A customer ordering on their phone picks when to collect. Each slot can only take so much food, so the kitchen is never
promised more than it can cook. Orders for later wait out of the way and join the kitchen's queue when it's time to start.

An optional feature: the Console gives it to a business (as D58), the owner switches it on. It is part of phone ordering
(#29) and needs it. With it off, phone ordering works as it does today.

## Agreed (owner, 2026-12-23)
- The limit is on **food per slot**, not the number of orders.
- It lives in the existing phone ordering.
- Whether **kiosk orders use up slots is a setting**. Staff can also just pause or close the kiosk.
- **Pay at the window first;** paying online (#39) straight after.
- **The owner sets it all in the admin:** the food limit and biggest order, how far ahead customers can order, and how times
  are shown.
- Times are shown as a **window** ("18:15 – 18:30") unless the owner picks one time ("18:15").
- Customers can **cancel up to a point**, never once the kitchen may have started. Following an order and reminders: #59.
- **Each business chooses how its slots fill,** because one way won't suit them all.
- **The menu shows what's available before ordering:** the earliest collection on a quiet line under the name, and a banner only
  when times are running low or gone (A in the lab).
- **Designs:** picker A (one line, "Change" opens the times); the kitchen's strip of slots with an Upcoming tab, Collect staying as tickets;
  settings as in the lab; tracker A.
- **Reminders** by calendar or by notification, the customer's choice (#59).

## How slots fill
The owner picks one in Settings → Phone ordering, from four cards with a small picture each. It can be changed any time;
orders already booked stay where they are.

| Choice | A big order | Suits |
|---|---|---|
| **Share slots** (starts as this) | Uses space left in the slot before | Most trucks |
| **Reserve slots** | Gets the slot before to itself (the 2021 plugin's way) | A calmer kitchen |
| **One slot only** | Is sent to the hatch if it doesn't fit | Small kitchens |
| **Count orders** | Counts the same as any other: so many orders a slot, no portions to set | Coffee, ice cream, simple menus |

"Maximum slots per order" shows only for the first two, and portions for the first three.

## How the food limit works (Share slots)
- Every dish counts as a number of **portions**: 1 unless changed, 0 for things that need no cooking (drinks, sauces), 2
  or more for slow ones. Set for the whole menu in one list, under the time slot settings.
- A slot has a **limit** in portions, such as 8 every 15 minutes.
- An order for 18:15 fills 18:15 first. If it doesn't fit, the rest comes from the slot **before** (18:00), because big
  orders are started earlier. **Big orders can use up to** 2 slots by default, so food isn't made too early.
- A time is offered only if the whole order fits that way. So a small order may still get a time a big one can't, and a
  big order needs more notice.
- Slots that have passed, or are too soon to cook for, never count.
- An order too big for the limit and spread together can never fit: the customer is told so, and to order at the hatch.
  Settings shows the biggest order the numbers allow.

Example, limit 8, up to 2 slots. 18:00 has 2 taken and 18:15 has 5. An order of 6 for 18:15 takes 3 from 18:15 and 3
from 18:00. An order of 12 can't have 18:15 (only 9 free), so its first time is later.

**What makes an order big?** Nobody has to say. It's big when it doesn't fit in its slot, worked out from the portions of its
dishes. Ingredients and extras don't count.

### Kiosk orders
- **On** (the default): a kiosk order takes the first free space from now on, going forwards. It is **never refused
  or delayed** by slots; if everything is full it goes over the limit. Phone customers then see later times.
- **A booked order never moves.** Whatever comes in after it, kiosk or phone, works around it. Only staff can move it.
- **Off:** kiosk orders are ignored, and the limit is for phone orders only.
- Orders staff ring in count the same way as kiosk orders.

## Which times are offered (proposed)
- From the location's opening hours, split shifts and closed days (already in Hatch), in Europe/London time. Hours that
  run past midnight belong to the day they started.
- First time: opening plus one slot, so there's time to cook. Last time: the last slot that starts before closing.
- Soonest time today: now plus the **notice** needed (one slot by default).
- **Days ahead:** today only by default, up to 14. Nothing is paid until collection, so far-ahead orders are the riskiest.
- **Place:** each day shows where the truck will be. A location can be left out of time slots. The truck can't be in two
  places, so if two locations' hours overlap, Settings says so and those times aren't offered until it's fixed.

## The customer (phone)
- **Before ordering,** the top of the menu says the earliest collection. With 5 times or fewer left that day it says "Only 5
  collection times left this evening" (the owner can switch that off). It counts times that still have room for one dish,
  and is always true, never a sales trick. Fully booked, not open yet and closed each say what the customer can do instead.
- Every phone order has a time. The soonest is already chosen, so someone standing at the truck taps nothing extra.
- With "days ahead" on, or before opening, the menu can be ordered from while the truck is shut: "Order for later".
- Full times are shown as full, not hidden; a closed day gives its reason.
- If adding food means the chosen time no longer fits, it says so and offers the nearest that does.
- **The last space can't be sold twice.** The server checks and books in one step. Whoever is second keeps their basket and
  is offered the nearest time.
- The order page shows the time, and lets the customer cancel until the owner's cut-off. That frees the space. The
  cut-off is when the order joins the queue, or earlier if the owner prefers; an order started early can't be cancelled.
- All wording is in the phone page's languages (D78).

### Kitchens that don't use every step
Some only have New, then Completed, and call the customer over (owner, 2026-12-23). Statuses belong to each business, so
nothing here may depend on a "Preparing" or "Ready" one:
- **The steps show only when there are three or more** the customer may see. With fewer, the page says "We've got your order",
  the collection time and "We'll call your name when it's ready". At the collection time it says to come to the window. It never
  claims the food is being cooked or is ready.
- **The order ready notification** is offered only when the owner has marked one of their statuses as "Ready to collect"
  (on Order statuses). Otherwise the setting says why it's off, and customers get the reminder and running late only.
- **Cancelling** goes by the time the order joins the queue, or staff starting it early, never by a status.
- **Everything else** (joining the queue, freeing a slot, late) goes by times and closed statuses too.

## The kitchen
- **The Upcoming tab,** beside All, Kiosk and Collect: orders for later as a column per time, with their food, so staff can see
  what to prepare for. No sound beyond a quiet notice, and not in the queue.
- **Joining the queue:** an order becomes a normal new ticket, with the new order sound, one slot before its first slot of
  cooking. Staff can start one early.
- The ticket shows the collection time, and its timer counts down to it. Late means past the collection time.
- **The strip:** the next two hours along the top, each slot filling up. Tap one to go to it in Upcoming, where
  staff can start an order early, move it, or close and reopen that time.
- Pausing removes the times inside the pause; later ones stay. Paused until resumed, or Close, removes the rest of today.
- **Stop orders for later days** is its own switch, and stays until switched back.
- **All of it works from the admin too** (D86): seeing upcoming orders, starting one early, moving it, and closing or reopening a
  time.
- Staff can move an order to another time, even a full one, after a warning. Voiding an order frees its space.
- Opening at a different location from the one booked warns staff, with the number of orders affected.

## Everything else it touches
- **Receipt:** prints when the order joins the queue, not when booked, with the collection time in bold.
- **Admin:** collection time on the order and in the order list (sortable, and a filter for upcoming).
- **Numbers and reports:** the order belongs to the day it's collected and takes that day's next number. It joins that
  day's trading session when one opens, so cash-up and the end-of-day report are right.
- **Stock:** an order for today takes its stock when booked; one for a later day takes it when that day opens. If there
  isn't enough, staff are told.
- **Waiting time and busy badge (D59):** upcoming orders don't count until they join the queue, and orders with a time are
  left out of what it learns from.
- **Phone limits (D64):** still 2 unpaid per phone and the item and money limits. The cap of 25 unpaid orders counts only
  orders in the queue; the slots cap the rest.
- **Kitchen display gone quiet (#47):** only stops orders for the next hour. Later ones can still be booked.
- **Names and phone numbers** come off 30 days after collection (D76).
- **If slots fail,** the kiosk and existing orders carry on (D55). The phone says to order at the hatch.

## Settings
| Setting | Starts as |
|---|---|
| Enable time slot ordering | Off |
| Slot length | 15 minutes (5, 10, 15, 20, 30, 60) |
| Portions per slot (or orders per slot) | 8 |
| How slots fill | Share slots |
| Show when times are running low | On |
| Maximum slots per order | 2 slots |
| Minimum notice | One slot |
| How far ahead customers can order | Today only (or tomorrow, a week, two weeks) |
| Ask for a phone number (later days only) | On |
| Show times as | A window, 18:15 – 18:30 (or one time) |
| Customers can cancel until | The kitchen starts it (or 30 minutes, 1 or 2 hours before, or never) |
| Offer a collection reminder (#59) | On |
| Offer an order ready notification (#59; only with Customer notifications, D91) | On |
| Biggest phone order (built, #47) | 20 items, £150 |
| Count kiosk orders | On |
| Portions per dish (one list, by category) | 1 |

All in Settings → Phone ordering. **"What this means"** sits beside them (agreed, owner 2026-12-23): it updates as they type,
before saving, and puts the numbers in plain words using the business's own dishes: food an hour, what counts as big, the
biggest order, the first time offered, when cancelling stops. On a phone it goes under the settings. It uses the same rules
as real orders (`plan.ts`), so it can't disagree with them, and warns when settings clash (20
items allowed but only 16 portions fit). A location can be left out. Limits per location or time of day come later if a truck asks.

## Data
- `orders`: `collect_at` and `queue_at` (when it joins the queue), both empty for an order without a time.
- `orders.customer_phone`, only on an order for a later day; `locations.book_ahead`, whether a location takes those.
- `slot_bookings`: tenant, brand, location, order, slot start (UTC), portions. One row per slot an order uses, kiosk included.
- `slot_changes`: a slot staff closed or gave a different limit.
- `items.portions`, a whole number, 1 by default. Copied to the booking, so later menu edits don't change it.
- Settings group `slots`. Module `src/modules/slots/`: `plan.ts` holds the pure rules (tested without a database),
  `openings.ts` a location's hours in UTC, `service.ts` the booking.
- **Booking** is one database statement that adds an order's rows only if every slot still has room, so two customers at
  the same moment can't both get the last space.

## Old plugins: what's kept
| From | Kept | Changed |
|---|---|---|
| 2021 | Big orders use the slot before; choosing which products count; live list of slots; closed switch | One order per slot becomes a food limit; closed for today ends by itself |
| 2022 | Day, then time; full and closed shown; reasons for closed days; time on receipts and orders; soonest first | Kiosk can count; the last space is held properly; later days are visible to staff |

## Booking before anyone has opened
Decided by the owner, 2026-12-23. With time slots on, customers can book from the opening hours; nobody has to tap Open
ordering first. Pause, Close and closed days still stop orders. If there are bookings and nobody has opened by the time
the first should be started, staff are warned. Without time slots, phones wait for someone to open, as today.

## The customer's side, as built (2026-12-23)
Today only. `slots/offer.ts` works out the times on offer from the hours, closures, bookings and notice; `slots/words.ts`
says what the top of the menu shows; `client/slot-picker.ts` runs the same rules on the phone, and checkout checks again.
- **Where:** where staff opened, or the location that opens next. If two locations' hours overlap, the one last traded at;
  if that doesn't settle it, no times are offered.
- **Staff open with no hours set** (or on a closed day): times for the next three hours.
- **A chosen time never moves by itself.** If it goes, or the order outgrows it, the phone says so and offers the nearest three.
- **A retry after no signal** returns the order already made, with its first time, never a second order.
- **Kitchen display quiet:** only the next hour's times are withheld, not later ones.
- **Limits on unpaid orders:** two per phone still; the 25 for the business gives way to the slots themselves (kept per
  time for orders that use no space, such as drinks).
- **Cancelling** works only on the phone that ordered, before the cut-off and before the kitchen moves it on.
- An order made before anyone opens joins the day's session when staff open, so the cash-up counts it.

## The kitchen's side, as built (2026-12-23)
`slots/kitchen.ts` serves the kitchen display and the admin's **Upcoming** page alike; `client/kds/upcoming.ts` draws the strip
and the tab.
- **Joining the queue needs nothing to run:** an order is upcoming while its `queue_at` is ahead. The display loads again
  at the next one's time, and plays the new order sound then. A new order for later only shows a short message.
- **Working on an upcoming order starts it:** Start now, or any change of its status, wherever that's done.
- **Moving** follows the same rules as booking, with the order's own food making room for itself, but not the minimum notice. If
  it doesn't fit, staff are asked first. An order already being made stays in the queue. The customer's page shows the new
  time; nothing else tells them yet, so staff are reminded to.
- **Closing a time** stops new orders for it; the ones in it stay.
- **Pause** for a set time removes only the times inside it. Until resumed, or Close, removes them all.
- **Receipts** print when the order joins: the printer, checking in, asks for any that just have. So later changes are
  on it, and one printed early isn't printed twice.
- **Not open yet:** the display and Today say so and offer Open ordering, and warn from when the first order should be
  started. Closing says how many booked orders are still to make.
- **Opened somewhere else** than booked: a warning with the number. Move brings an order to where the truck is, at its own
  time too. Its food only counts towards that location's times once it's moved.

### Receipts, orders and figures, as built
- **Receipt:** COLLECT and the time in large type under the name, with the day when it isn't the day it was ordered. The receipt
  preview has a Booked sample while time slots are on.
- **Order list:** a Collect column to sort by, and an Upcoming filter (soonest first). The order's page says when it joins.
- **Today counts a booked order once the kitchen has it**, not when it was booked, so the hours chart and "than last week" compare
  like with like. How many are still to come is said underneath.
- **Cash-up:** an unpaid order booked during an earlier shift that day moves to the shift that opens next, which takes the money.
  A paid one stays with the shift that took it.
- **Stock** for today comes off when booked and goes back if the customer cancels.

## Later days, as built (2026-12-29, D92)
- **Off to start with:** Settings → Phone ordering → "How far ahead customers can order": today only, today and tomorrow, a week or
  two weeks.
- **The customer** picks a day, then a time. Each day says where the truck will be, and a day at two places shows both. While
  the truck is closed or paused, or today is full, the menu can still be ordered from for another day, and says the earliest time.
- **A phone number** is asked for on later days only, if the owner wants it (on to start with). Staff see it on Upcoming and on
  the order in the admin, not on the kitchen display. It goes with the name, 30 days after collection.
- **Times** come from the opening hours. A closed day has none, and a location can be left out (its Details in Settings). Where two
  locations' hours overlap, neither is offered for those hours, and Settings → Locations says so.
- **The menu** is the one for the place they'll collect from; the order is refused with a reason if a dish isn't on it.
- **Staff** see later days under Upcoming, on the kitchen display and in the admin: an order can be moved to another time that day,
  or cancelled, but not started. "Stop orders for later days" stays until switched back; booked orders stay.
- **Closed after all:** a closed day added with orders already booked is a warning on the kitchen display, Upcoming and Today.
- **The order** has the number and day it's collected on, joins that day's shift when it opens, and takes its stock then.
- **Not done:** something sold out today can't be ordered for a later day, and staff can't move an order to a different day
  (cancel it and call instead).

## Order of work
1. Lab. **Done 2026-12-23.**
2. The rules and their tests, tables and booking (**built 2026-12-23**); settings with "What this means", portions per dish (**built 2026-12-23**).
3. Phone: picker, booking, order page (**built 2026-12-23**, today only).
4. Kitchen: upcoming, joining the queue, the strip, pause and close, all from the admin too (**built 2026-12-23**, today only).
5. Receipt, admin order list, reports, stock (**built 2026-12-24**, today only).
6. Reminders (#59): the calendar (**built 2026-12-24**, D89, to try on real phones) and notifications (**built 2026-12-24**, D90; given in the Console, D91; need testing on real phones).
7. Later days: ordering while shut, locations, the stop switch, a phone number (**built 2026-12-29**, D92).
8. Paying online (#39): the space is held for a few minutes while the customer pays.
