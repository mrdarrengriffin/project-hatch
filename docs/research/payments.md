# UK payment options for Hatch: keep Square, then add machines with signal

**As of 22 December 2026.** Fees and features change; every source was checked on this date. Prices for machines and monthly plans exclude VAT unless stated. This is research, not legal, tax or financial advice.

## 1. Summary: Square covers the start, and four routes cover every order

**Recommendation (judgement): keep Square as the main provider, add its hosted payment page for phone orders, and make a card machine with its own mobile signal the next in-person job.** SumUp is the leading candidate for that, if it agrees two things in writing. Mollie is cheaper on paper and could overtake it, but its UK position is not confirmed. Every other card machine already works in standalone mode, where staff key in the amount and tap Paid. Hatch's own fee should rest on a monthly statement, because that is the only method that covers cash and works with every provider.

Three findings drive this:

- **Signal matters more than an offline feature.** No provider checked offers dependable offline card payments when Hatch's server starts the sale. [[1]][s1] [[2]][s2] [[3]][s3] Square's machines have no SIM; SumUp Solo and Stripe S710 do. [[4]][s4] [[5]][s5] [[6]][s6]
- **Fixed pence hurt small orders.** On a £10 sale in person, Square costs 17.5p, SumUp 16.9p, Stripe 24p and Mollie 12p. [[7]][s7] [[8]][s8] [[9]][s9] [[10]][s10]
- **Few providers will collect Hatch's fee.** Square, Stripe, Adyen, Viva.com, Mollie and Ryft document it. The UK position still needs checking for Square card machines, Mollie and Viva.com.

### The shortlist

| Order | Provider | Why | What must be true first |
|---|---|---|---|
| 1 | **Square** (built) | Already works; card machine, phone and payment links on one account; documented Hatch fee; no dispute fee | A live UK test of Hatch's fee on a Terminal |
| 2 | **SumUp**, Solo machine only | £79, own SIM with free data, low flat rates, usually money next day | SumUp approves payment access and switches on mobile data for server-driven sales. No Hatch fee in its public API, so invoice |
| Ask now | **Mollie** | 12p on £10 in person, £45 machine with 4G, documented Hatch fee in person and online | Written UK confirmation. The £45 machine has no chip-and-PIN slot |
| Fallback | **Stripe** | Best-documented option with 4G, Hatch's fee and Pay by Bank | Accept 24p on £10, a £229 machine and slower first payouts |
| Everyone else | **Standalone** | Works today with any machine | Nothing |

If collecting Hatch's fee automatically matters more than the truck's costs, put Stripe or Mollie ahead of SumUp.

### How to offer each way of paying

| Where | Main way | Backup |
|---|---|---|
| **Kiosk** | Hatch page beside a card machine Hatch drives | A QR code on the kiosk that opens a payment page on the customer's phone; then pay at the window |
| **Customer's phone** | The provider's hosted payment page, with card, Apple Pay and Google Pay | "Pay at the window" |
| **Window** | Its own card machine driven by Hatch, so it doesn't block the kiosk | A standalone machine, with the provider's offline mode on where it has one |
| **Cash** | Order held as "cash to collect" until staff take the money | None needed; it works without signal |

### What to do first

1. Take one small live UK Square Terminal payment with a Hatch fee, then refund it.
2. Build Square's hosted payment page for phone orders, then reuse it as a QR code on the kiosk.
3. Email SumUp and Mollie the questions in section 6. Build whichever gives a usable answer.
4. Add proper cash-up and an "other / organiser's till" payment type.
5. Before charging any percentage, get a payments lawyer and an accountant to check section 5.

### Terms used

- **API:** the way one computer system instructs another. "Hatch drives the machine" means Hatch's server sends it the amount through the provider's API.
- **Webhook:** a message the provider sends Hatch when something happens, such as "paid".
- **Hosted payment page (hosted checkout):** a page run by the provider. The customer leaves Hatch, pays and comes back.
- **Platform fee (application fee):** Hatch's cut, taken by the provider from a payment and sent to Hatch.
- **OAuth:** the "sign in and approve" screen that connects a business's account without sharing a password or key.
- **Chargeback (dispute):** a customer asks their bank to reverse a card payment.
- **Interchange and scheme fees:** what the customer's bank and Visa or Mastercard charge. Most small-business rates include them; Adyen adds them on top.
- **Sandbox:** a provider's test system, with no real money.

## 2. Comparisons: cheap percentages, fixed pence and signal pull in different directions

"Not found" means it was not in the public pages read. It does not mean it doesn't exist. Marks: **†** secondary source, such as a review; **‡** seen only as a search extract; **?** unconfirmed or conflicting.

### Costs

Worked costs are recalculated from the quoted rates: £10 × percentage, plus fixed pence. They cover an ordinary UK consumer card and leave out monthly charges.

| Provider | In person | £10 in person | Online | £10 online | Monthly cost | Dispute fee |
|---|---|---|---|---|---|---|
| **Square** | 1.75% [[7]][s7] | **17.5p** | 1.4% + 25p [[11]][s11] | **39p** | £0 [[7]][s7] | £0 [[12]][s12] |
| **SumUp**, pay as you go | 1.69% [[8]][s8] | **16.9p** | 2.5% [[8]][s8] | **25p** | £0 [[8]][s8] | £10† [[13]][s13] |
| **SumUp Plus** | 0.99% [[8]][s8] | **9.9p** | 2.5% [[8]][s8] | **25p** | £19 [[8]][s8] | £10† [[13]][s13] |
| **Stripe** | 1.4% + 10p [[9]][s9] | **24p** | 1.5% + 20p [[14]][s14] | **35p** | £7 per 4G reader [[15]][s15] | £20, plus £20 to contest [[16]][s16] |
| **Mollie**, pay as you go | 1.20% [[10]][s10] | **12p** | 1.20% + 20p [[17]][s17] | **32p** | £0 [[10]][s10] | Not found |
| **Mollie Pro** | 0.85% + 10p [[10]][s10] | **18.5p** | 1.20% + 20p [[17]][s17] | **32p** | £20 [[10]][s10] | Not found |
| **PayPal Point of Sale** (was Zettle) | 1.75% [[18]][s18] | **17.5p** | 1.2% + 30p card; 2.9% + 30p PayPal [[19]][s19] | **42p; 59p** | £0 [[18]][s18] | £14 on the general list [[19]][s19] |
| **Viva.com** | 1.69%‡ [[20]][s20] | **16.9p** | 2.19% + 24p? [[20]][s20] | **45.9p** | From £3.99, plus machine and user charges† [[21]][s21] | €20†, 2018 list [[22]][s22] |
| **Dojo** | 1.2% + 5p† [[23]][s23] | **17p** | Quote [[24]][s24] | Unknown | Software free or £25† [[23]][s23] | £28†, old list [[23]][s23] |
| **Teya** | 1.59% [[25]][s25] | **15.9p** | Not found | Unknown | £29.99 in months under £2,500 [[25]][s25] | Not found |
| **myPOS** | 1.10% + 7p [[26]][s26] | **18p** | 1.30% + 15p [[26]][s26] | **28p** | £0 [[26]][s26] | Not found |
| **Revolut Business** | 0.8% + 2p [[27]][s27] | **10p** | 1% + 20p [[27]][s27] | **30p** | From £10 (2025) [[27]][s27] | £15 (2025) [[27]][s27] |
| **Adyen** | 11p + 0.60% + interchange + scheme [[28]][s28] | **17p plus those** | Same [[28]][s28] | **17p plus those** | Minimum invoice, amount not published [[28]][s28] | Not found |
| **Worldpay** Simplicity | 1.50% [[29]][s29] | **15p** | Quote | Unknown | Rental not published; 18-month contract [[29]][s29] | Not found |
| **Ryft** | Quote [[30]][s30] | Unknown | Quote [[30]][s30] | Unknown | Monthly fee, by quote [[30]][s30] | Not found |
| **takepayments** | Quote [[31]][s31] | Unknown | Quote | Unknown | Quote; 12-month contract [[31]][s31] | Not found |

What the table means for a truck:

- **SumUp Plus pays for itself above about £2,714 a month** of eligible in-person cards (£19 ÷ 0.70%). Its low rate excludes premium, business, international and Amex cards, which stay at 1.69%. The page is inconsistent on whether European cards qualify. SumUp's pages also disagree on the commitment: one says 12 months, another says cancel any time. [[32]][s32] [[8]][s8]
- **Stripe matches Square in person only at about £28.57** (10p ÷ 0.35%). Below that it costs more.
- **Online, SumUp is cheaper than Stripe below £20** and cheaper than Square below about £22.73. SumUp's price list gives links and bookings as examples of "online payments", so confirm that 2.5% also covers checkouts Hatch creates. [[8]][s8]
- **Other cards can cost far more.** Non-UK cards in person cost 3.25% at Square. [[11]][s11] Stripe charges 2.9% + 10p for cards from outside the UK and EEA. [[9]][s9] Business cards cost 2.90% at Mollie on pay as you go [[10]][s10] and 2.85% + 7p at myPOS. [[26]][s26]
- **VAT on fees was not checked for every provider.** Where it is charged, a truck that isn't VAT-registered pays 20% more.

### Machines and day-to-day trading

| Provider and machine Hatch could drive | Price | Own mobile signal | Battery | Offline when Hatch starts the sale | Offline in its own app |
|---|---|---|---|---|---|
| **Square Terminal** | £149 [[7]][s7] | No [[4]][s4] | "All day" [[4]][s4] | No [[1]][s1] | Yes, with limits [[1]][s1] |
| **Square Handheld** | £169 [[7]][s7] | No [[33]][s33] | "Through a shift" [[33]][s33] | No [[34]][s34] | Yes, with limits [[1]][s1] |
| **SumUp Solo** | £79 [[35]][s35] | Yes, free data [[5]][s5]; must be enabled for Hatch's route [[36]][s36] | "A full working day" [[35]][s35] | No [[2]][s2] | Yes [[5]][s5] |
| **Stripe S710** | £229 + £7 a month [[15]][s15] | Yes, 4G [[6]][s6] | 15 hours, estimated [[6]][s6] | No [[3]][s3] | No [[37]][s37] |
| **Mollie Tap** | £45 [[38]][s38] | Yes, 4G [[10]][s10] | "All-day" [[10]][s10] | Not mentioned; assume no | Not mentioned |
| **PayPal Terminal** ? | £149 [[39]][s39] | Yes, but unclear for Hatch's route [[39]][s39] [[40]][s40] | 12 hours; 4–6 if busy [[39]][s39] | Not listed | No [[41]][s41] |
| **Dojo Go Max** | £149, or £25 a month† [[23]][s23] | Mobile data offered [[24]][s24] | Up to 10 hours† [[23]][s23] | None published† [[23]][s23] | None published† [[23]][s23] |
| **Teya Go / Pro** | £109 / £139 [[25]][s25] | Yes, 4G [[42]][s42] | 12+ / 14+ hours [[42]][s42] | No, must be online [[43]][s43] | None mentioned [[42]][s42] |
| **myPOS Flex / Ultra** | £59‡ / £179 [[44]][s44] [[45]][s45] | Yes, free data [[45]][s45] | Not found | Not established | Ultra yes; Flex not listed [[46]][s46] |
| **Revolut Terminal** | £169‡ [[47]][s47] | eSIM needed for offline mode‡ [[48]][s48] | Not found | No, must be online [[49]][s49] | Yes, may need approval‡ [[48]][s48] |
| **Viva.com** (several PAX models) | £220 and up† [[21]][s21] | Not found by model | Not found | No [[50]][s50] | Yes, by a local or app route [[50]][s50] |
| **Adyen** (e.g. S1F2) | Not published [[28]][s28] | Yes, on 4G models [[51]][s51] | Not found | Only if signal drops after the request arrives [[52]][s52] | Yes [[52]][s52] |

With any offline mode, the truck normally carries the loss if a stored payment is later declined. [[1]][s1] [[53]][s53] [[52]][s52]

| Provider | When money arrives | Fee returned on a refund? | Sign-up, holds and freezes |
|---|---|---|---|
| **Square** | Next day or 1–2 working days, free [[7]][s7] | No [[54]][s54] | Minutes to open†; holds on new or fast-growing accounts listed as a drawback† [[55]][s55] |
| **SumUp** | By 7am next day into a SumUp account [[35]][s35]; may be slower to another bank [[53]][s53] | No† [[13]][s13] | May withhold payouts and keep a reserve [[53]][s53]; Ombudsman cases show it happens, not how often‡ [[56]][s56] |
| **Stripe** | First payout after 7 days, then 3 working days [[57]][s57] | No [[9]][s9] | Freezes during checks called the most common complaint† [[58]][s58] |
| **Mollie** | Up to 5 free payouts a month [[59]][s59] | Not found | May switch off in-person access without giving reasons [[60]][s60] |
| **PayPal Point of Sale** | 1–2 working days, [[61]][s61] or minutes to a PayPal balance† [[62]][s62] | **Yes** in person [[63]][s63]; no for online PayPal [[19]][s19] | May delay payouts; no reliable count |
| **Viva.com** | Real time into a Viva account† [[21]][s21] | No, plus 30p† [[21]][s21] | Reviews describe blocked accounts, none read from the UK† [[64]][s64] |
| **Dojo** | Next working day at 10am† [[23]][s23] | 50p charge per refund† [[23]][s23] | About a week to first payment† [[65]][s65] |
| **Teya** | Next day, weekends included [[25]][s25] | Not found | Checks take 1–3 working days [[25]][s25] |
| **myPOS** | Seconds into a myPOS account; £1.50 to move to a bank [[66]][s66] | Not found | Not researched in depth |
| **Revolut** | Not found | Not found | Not researched |

No provider publishes how often it freezes accounts. Review scores mix countries, so they are not used to rank anyone here.

**Tips and receipts.** Square can ask for the tip on the Terminal, or Hatch can ask on the kiosk and send the amount. [[67]][s67] SumUp takes three tip percentages with each request. [[68]][s68] Stripe lists UK tipping on the reader [[69]][s69], though a heading on its server-driven page says "US only"; test it. Dojo's API has a tip field [[70]][s70], and Mollie switches tips on per machine. [[71]][s71]

### Integration level

These grades use Hatch's own definitions in `docs/providers.md`. **Full** means Hatch sends the amount, is told the result by webhook and refunds by API. **Partial** means Hatch sends the amount but something is missing, such as a webhook. **Standalone** means staff do both by hand.

| Provider | Level | Result reaches Hatch by | Cancel / refund by API | Testing without a machine | Connecting a business |
|---|---|---|---|---|---|
| **Square** | **Full** (built) | Webhook, polling backup [[72]][s72] | Yes / yes [[73]][s73] [[72]][s72] | Yes [[74]][s74] | OAuth [[75]][s75] |
| **SumUp** | **Full, Solo only** [[2]][s2] | Webhook, then check [[36]][s36] | While waiting / yes [[36]][s36] [[68]][s68] | Yes [[76]][s76] | OAuth; payment access approved by hand [[77]][s77] |
| **Stripe** | **Full**, smart readers only [[3]][s3] | Webhook, polling backup [[78]][s78] | Yes / yes [[79]][s79] | Yes [[80]][s80] | Stripe-hosted sign-up; OAuth not advised for new platforms [[81]][s81] |
| **Mollie** | **Full** on paper; UK to confirm | Webhook [[82]][s82] | Only when allowed [[83]][s83] / yes [[84]][s84] | Yes [[85]][s85] | OAuth [[86]][s86] |
| **Dojo** | **Full** | Webhooks, and polling expected [[87]][s87] | Before an attempt / yes [[87]][s87] | Yes [[87]][s87] | Pasted API key, plus IDs Dojo issues [[70]][s70] |
| **Adyen** | **Full** | Immediate or webhook [[88]][s88] | Yes / yes [[89]][s89] [[90]][s90] | Test machine needed [[91]][s91] | Businesses signed up under Hatch's own account [[92]][s92] |
| **Viva.com** | **Full**, with a conflict over models | Webhook or polling [[50]][s50] | Yes / yes [[50]][s50] | Not found | Partner (ISV) programme [[93]][s93] |
| **Ryft** | **Full**, but refunds ask for the card [[94]][s94] | Webhook [[95]][s95] | Yes / card present [[96]][s96] | Needs a real machine [[95]][s95] | Sub-accounts under Hatch; no OAuth [[97]][s97] |
| **Teya** | **Partial** by Hatch's definition | Live stream or polling; no in-person webhook [[98]][s98] | Requested / yes [[98]][s98] | Yes, a mock app [[43]][s43] | Six-digit code or OAuth [[99]][s99]; yearly certification call [[100]][s100] |
| **myPOS** | **Partial**: Carbon, Ultra, Sigma, Flex only [[101]][s101] | Unsigned webhook without a payment ID from 19 Jan 2027, so check by API [[102]][s102] | Yes / yes [[101]][s101] | Demo system [[103]][s103] | OAuth plus merchant approval [[104]][s104] |
| **Revolut** | **Partial**: Terminal only [[49]][s49] | Polling [[49]][s49] | While pending / yes [[105]][s105] [[106]][s106] | Sandbox‡ [[107]][s107] | Pasted API key‡ [[107]][s107] |
| **PayPal Point of Sale** | **Partial at best**; treat as standalone | Live connection held open; no webhook [[108]][s108] | Yes / not found [[109]][s109] | Only a live server listed [[110]][s110] | OAuth; approval unclear |
| **Worldpay, takepayments, Global Payments, Clover, Elavon** | **Partial or unproven** | Mostly by sales agreement | Varies | Varies | Sales-led |
| **Tyl, Barclaycard, Lopay, Flatpay** | **Standalone** (no public API found) | Staff tap Paid | By hand | None | None |

The research notes graded Teya "full" because it has complete control by API. It is "partial" here because Hatch's definition requires a webhook. Hatch could still give staff much the same experience by checking every second or so.

### Hatch's own fee

| Provider | In person, UK | Online, UK | Approval | If the payment is refunded | Provider's charge on the fee |
|---|---|---|---|---|---|
| **Square** | **Documented for GB; not proven live** (conflict below) [[72]][s72] [[111]][s111] | **Yes** [[75]][s75] [[112]][s112] | None special, says Square staff [[112]][s112] | Fee returned in proportion by default [[112]][s112] | None found |
| **Stripe** | **Yes**, on the business's own payment [[113]][s113]; prove in test mode | **Yes** [[114]][s114] | None found | Hatch keeps it unless it asks to return it [[114]][s114] | None [[114]][s114] |
| **Mollie** | **Documented; UK not stated outright** [[86]][s86] | **Documented**; UK not stated outright [[115]][s115] | Sign the developer agreement [[116]][s116] | Hatch keeps it [[115]][s115] | None found |
| **Viva.com** | **Documented; UK and cloud route unconfirmed** [[93]][s93] [[117]][s117] [[118]][s118] | **Documented; UK unconfirmed** [[93]][s93] | Application, checks and sales sign-off [[93]][s93] | Reversed [[93]][s93] | Not found |
| **Ryft** | **Yes** [[97]][s97] | **Yes** [[119]][s119] | Sales-led; refuses pre-revenue start-ups [[30]][s30] | Hatch keeps it unless set otherwise [[120]][s120] | Not found |
| **Adyen for Platforms** | **Yes** [[121]][s121] | **Yes** [[122]][s122] | Contact sales [[92]][s92] | Reversed in the same split [[123]][s123] | Adyen's fees fall on Hatch by default [[124]][s124] |
| **PayPal** | None in the card machine request [[109]][s109] | **Yes**, approved partners; UK not named [[125]][s125] [[126]][s126] | PayPal approval [[126]][s126] | Can be set if PayPal enables it [[125]][s125] | None mentioned |
| **SumUp** | No API field [[68]][s68] | No API field [[68]][s68] | A negotiated partner deal is possible [[53]][s53] [[127]][s127] | n/a | Not public |
| **Worldpay** | Not public | Split payments documented [[128]][s128] | Not found | Not found | Not public |
| **Dojo, Teya** | None in the public API [[70]][s70] [[98]][s98] | None in the public API [[70]][s70] [[129]][s129] | n/a | n/a | n/a |
| **myPOS, Revolut** | None found | None found [[130]][s130] | n/a | n/a | n/a |

### Payment methods against kiosk, phone and window

Ratings are judgement.

| Method | Kiosk | Customer's phone | Window | Cost on £10 | Can a provider collect Hatch's fee? |
|---|---|---|---|---|---|
| **Machine driven by Hatch** | **Best** | n/a | **Best** | 12p–24p on the shortlist, pay as you go | Some providers |
| **Standalone machine** | Pay at the window | Pay at the window | Good backup | The machine's own rate | No |
| **Tap to Pay on a phone** | Poor; not possible on iPad | n/a | Possible extra | 16.9p SumUp; 17.5p Square; 34p Stripe | Depends on the route |
| **Hosted payment page** | Through a QR code | **Best** | Through a QR code | 25p–39p on the shortlist | Yes: Square, Stripe, Mollie |
| **Apple Pay, Google Pay** | Tap the machine | **Best**, inside the hosted page | Tap the machine | Same as the card | Same as the card |
| **Pay by Bank** | Poor | Fair to good | Poor | 24.5p–30p | Yes: Stripe, Mollie, GoCardless [[131]][s131] [[115]][s115] [[132]][s132] |
| **PayPal** | Poor | Fair to good | Fair, by QR | 25p QR; 59p checkout | Approved partners |
| **Revolut Pay** | Fair, own customers only | Good, own customers only | Fair | 7p–35p by route | Through Stripe |
| **Klarna, Clearpay** | Poor | Poor | Poor | 80p–90p | Yes, but not worthwhile |
| **Cash** | Order, then pay at the window | Order, then pay at the window | **Best** | About 2p–16p to bank, plus time | No |
| **One business's gift card** | Good | Good | Good | Card fee when sold | No on Square |
| **Wristband or organiser's till** | Order only | Order only | On the organiser's device | Set by the organiser | No |

## 3. Providers: a few fit Hatch deeply, and the rest stay usable by hand

### Square: keep it as the base

Square gives Hatch card machine, hosted page and links through one connected account. Its public documentation covers a platform fee on all three. [[75]][s75] The fee can be up to 90% of a payment, or 60% if the payment is under £4. Hatch needs its own UK Square account and an extra permission from each business. [[75]][s75]

**The conflict over card machines in the UK.** The current Terminal API page names GB among the countries where application fees work [[72]][s72], and the current international page gives no UK exception. [[133]][s133] Against that, a Square forum lead wrote in July 2024 that Terminal app fees were not supported outside the US. [[111]][s111] In October 2026 staff confirmed the fee for a UK platform, but not specifically on card machines. [[112]][s112] Two current official pages outweigh an older forum reply, so the likely answer is yes. It is still not proof: **one live UK payment and refund would settle it.**

A second point needs asking. In a thread about Japan, Square staff said app fees should pay for the application's service, "not take a recurring cut of the seller's sales", then called that "only a soft limit". [[134]][s134] If Hatch charges a percentage, get Square's view in writing.

The weak spot is signal. Neither Square machine has a SIM. [[4]][s4] [[33]][s33] Offline payments don't work when Hatch drives the Terminal [[1]][s1], so staff would have to switch to Square's own app. Square's pages also disagree on offline taps: its help page excludes physical contactless cards [[1]][s1], while its Terminal specifications include contactless. [[4]][s4]

The Handheld (£169) is promising but untested in the UK. Square's monitoring page [[135]][s135] and forum staff [[136]][s136] say it works with the Terminal API; the hardware comparison still lists only the Terminal. [[34]][s34]

One charge to check: Square lists a **1% fee when its Orders API is used with a non-Square payment**. [[137]][s137] Cash and standalone sales should therefore stay in Hatch's own records.

### SumUp: the best-value answer to poor signal, with two gates

The Solo costs £79, has its own SIM with free data [[35]][s35] [[5]][s5], and can be driven from any server. [[36]][s36] Other SumUp readers sold in the UK are not listed as supported, so they are standalone. [[2]][s2]

SumUp must do two things by hand: approve the `payments` permission [[77]][s77], and enable mobile data for server-driven sales. [[36]][s36] **Without the second, the Solo needs Wi-Fi just as Square does.** SumUp also strongly recommends keeping it plugged in when used this way. [[36]][s36]

There is no platform fee field in the API. [[68]][s68] SumUp's terms do allow it to collect service fees for a partner by agreement [[53]][s53], so ask, but plan to invoice.

### Mollie: potentially the strongest fit, once the UK is confirmed

Mollie documents one API for machines and online, OAuth, a virtual test machine and a platform fee on both. [[86]][s86] [[85]][s85] [[115]][s115] Its UK in-person price is 1.20% with no monthly charge. [[10]][s10]

**What conflicts.** Mollie announced the UK launch of Tap in March 2026 [[138]][s138], publishes UK prices [[10]][s10] and sells in-person payments to UK platforms. [[139]][s139] A help page, seen only as a search extract, limits terminals to businesses in the Netherlands, Belgium, Germany and France. [[140]][s140] That page may be old, or may cover other machines. The UK evidence is stronger for **in-person payments existing**. For the **platform fee**, nothing read excludes the UK, but nothing says "UK" outright either. A written answer from Mollie would settle both.

The £45 Tap machine takes **contactless only**. [[141]][s141] A card that must be inserted would need another way to pay. The A920 Pro, made by PAX, has chip and PIN and 4G [[142]][s142], but PAX machines need the Pro plan. [[10]][s10] That means £20 a month on a one-year contract [[38]][s38], and 18.5p on £10. Mollie's price pages also describe online rates for European cards differently; the UK consumer figure is 32p on £10 either way. [[59]][s59] [[17]][s17]

### Stripe: the dependable fallback, at a higher cost

Stripe's S710 has 4G and a published 15-hour battery estimate. [[6]][s6] Fees, testing and failure handling are well documented. Stripe says it adds no charge on the platform's fee. [[114]][s114] The suitable model is a **direct charge**, where the payment belongs to the business and Hatch receives only its fee. [[143]][s143]

If Stripe sets and collects its own fees from the business, Connect (its platform product) costs Hatch nothing. If Hatch sets the pricing, it costs £2 per active account a month plus 0.25% + 10p per payout. [[144]][s144] Use the first.

The drawbacks are 24p on a £10 order, a week's wait for the first payout [[57]][s57] and complaints about freezes. [[58]][s58] The notes disagreed on whether the £20 dispute fee was confirmed; one researcher found it on Stripe's own UK page, so it is treated as confirmed. [[16]][s16]

### Ryft: technically suited, commercially early

Ryft documents a platform fee both on its machines and online. [[97]][s97] [[119]][s119] One set of notes had not seen the in-person field; another linked directly to it, so it is treated as documented. Prices are by quote, and Ryft says it "doesn't work with pre-revenue startups". [[30]][s30] Each truck would sit under Hatch's Ryft account, with fees falling on Hatch unless passed on. [[145]][s145] That differs from each business having its own account.

### Viva.com: ask before spending time on it

Viva can drive card machines and its own app on a phone from a server, with the UK listed. [[50]][s50] Its partner programme pays software partners a fee per transaction. [[93]][s93]

**The UK fee is unconfirmed.** The programme text refers to merchants in the EEA (the EU plus Iceland, Liechtenstein and Norway), which excludes the UK. [[93]][s93] Viva also runs a UK page for software vendors with UK customer quotes. [[146]][s146] For server-driven machines, a third-party code library includes the fee [[147]][s147], but no official page showing it was read. Viva's page also both lists some PAX machines as supported and says they are not. [[50]][s50] Written answers from Viva are needed on all three.

A review reports a 12-month contract that needs six months' notice, and says monthly machine rental is closed to sole traders.† [[21]][s21]

### Adyen: complete, but the wrong shape for now

Adyen has 4G machines, server control and split payments. [[88]][s88] [[51]][s51] [[121]][s121] But Hatch would sit between Adyen and the trucks, with fees and disputed amounts landing on Hatch's balance by default. [[124]][s124] [[148]][s148] It is sold through sales, with an unpublished minimum invoice. [[92]][s92] [[28]][s28] The notes held two Adyen prices; this report uses the UK page (11p + 0.60%) rather than the general one ($0.13 + 0.80%). [[28]][s28] [[149]][s149]

### Dojo: a good later integration if trucks already use it

Dojo offers full server control, webhooks and a public sandbox. [[87]][s87] It has no OAuth or platform fee in its public API. [[70]][s70] Live card machine calls need IDs issued by Dojo [[70]][s70], and its fee schedule allows a surcharge for payments sent by partner software. [[24]][s24]

Actual rates are set in each agreement. [[24]][s24] Reviews conflict: the newest gives 1.2% + 5p [[23]][s23], while two others give £39.99 a month covering £3,999 of sales, then 1%. [[65]][s65] [[150]][s150] Only a real quote settles it.

### Teya: easy to connect, awkward for seasonal trucks

A business can connect by typing a six-digit code on the machine. [[99]][s99] There is no in-person webhook. [[98]][s98] Hatch would need a live certification call that lasts one year. [[100]][s100] **The £29.99 fee in months under £2,500 could hit trucks that close for winter.** [[25]][s25] An older review gives quite different prices [[151]][s151]; this report uses Teya's current page.

### PayPal Point of Sale (formerly Zettle): standalone for now

Zettle by PayPal has been renamed. [[152]][s152] Its Reader Connect service can send an amount from a server, but Hatch would have to hold a live connection open, and no webhook or refund call was found. [[108]][s108] [[109]][s109]

PayPal's pages contradict each other on the machine. The overview says only the PayPal Terminal works [[153]][s153]; the comparison table shows only the PayPal Reader over Wi-Fi. [[40]][s40] PayPal must say which is right. Online PayPal is a separate product and a separate integration.

### myPOS and Revolut: low cost, no collected fee found

**myPOS** has no monthly fee and includes a SIM with free data. [[26]][s26] [[45]][s45] Its server API excludes the cheapest machines, including the Go 2. [[101]][s101] A review quotes a lower Amex rate, but myPOS's own page says 2.45% + 7p. [[26]][s26]

**Revolut** costs 10p on £10 plus a monthly plan, among the lowest rates here. [[27]][s27] Only its £169 Terminal can receive an amount from Hatch. [[49]][s49] The full UK fee list read is from February 2025. UK availability of server-sent payments was not confirmed, because Revolut's UK pages refused automated reading.

### Worldpay, takepayments and Global Payments: plan for standalone

Worldpay now belongs to Global Payments, and takepayments is moving to that brand. [[154]][s154] [[155]][s155] Worldpay's Simplicity plan is 1.50% on an 18-month contract. [[29]][s29] takepayments offers a server route only to selected partners. [[155]][s155] Global Payments documents a suitable API, but availability is through sales. [[156]][s156]

### Smaller and bank-owned options: standalone

- **Lopay:** 0.79% with weekly payout, 0.99% standard or 1.79% instant (7.9p, 9.9p or 17.9p on £10), with no monthly fee. [[157]][s157] [[158]][s158] Cheap for a truck happy to key amounts in.
- **Flatpay:** 1.49% (14.9p on £10), no monthly fee. [[159]][s159]
- **Tyl by NatWest:** 1.39% + 5p (18.9p), machines from £13.99 a month. [[160]][s160] Sources conflict on whether a 12-month minimum applies.‡ [[161]][s161]
- **Barclaycard:** custom rates; most machines are on 12- or 18-month terms. [[162]][s162]
- **Clover:** from £15 a month, rates by quote [[163]][s163]; offline payments are not supported in the UK. [[164]][s164] **Lloyds Cardnet** supplies Clover machines from about £21 a month.‡ [[165]][s165]
- **Elavon:** sales-led, with no public prices found. [[166]][s166]

### Left out, and why

**Checkout.com** launched in-person payments in October 2026 for large businesses. [[167]][s167] **NMI** links software to other companies' machines, so a truck wouldn't sign up with it directly. [[168]][s168] **Paymentsense** is the same company as Dojo.‡ [[169]][s169] Handepay, UTP, PayPoint, Shopify POS, Tide, Trust Payments, Worldline, Nuvei and Monek were **not researched**, so no view is given. No figures were found on which providers food trucks use most.

## 4. Payment methods: cards and cash do the work, and most others can wait

### Card machine driven by Hatch

This is the best route for the kiosk and window. The kiosk stays a web page; the machine handles tap, chip and PIN. On the machine, Apple Pay and Google Pay are ordinary taps with nothing for Hatch to set up.

**Self-service rules.** Stripe counts a kiosk with staff nearby as "semi-attended" and allows its normal readers. [[170]][s170] Square calls a kiosk attended only if customers can't reach it out of hours, it is in a worker's sight, and trained staff can help. [[171]][s171] Square wrote that for a different product, so ask whether it covers the Terminal. Visa's test is whether someone representing the business is physically present. [[172]][s172] **Mastercard's rules were not read**, because its site refused automated access, so the provider must confirm that side.

On that evidence, a kiosk used beside a staffed window is fine with ordinary machines (judgement, not a ruling). Hatch should close the kiosk when the truck isn't trading. A kiosk with nobody there needs special hardware; Stripe's is only in private preview in the UK. [[173]][s173]

**When the result is unknown**, hold the order as "checking payment" and ask the provider before trying again. A Stripe reader that drops out mid-sale may send no webhook. [[78]][s78] The S710 can fail for 15 seconds to 2 minutes while switching to 4G. [[174]][s174] A Square request expires after five minutes. [[175]][s175]

**The contactless limit.** The legal £100 cap ended on 19 March 2026. [[176]][s176] None of the 17 large firms that replied to a March survey was changing its limit at once.† [[177]][s177] Visa's UK figure is still £100. [[172]][s172] Banks still ask for a PIN from time to time, so a chip-and-PIN or phone-wallet fallback matters.

### Standalone machine

Any provider's machine works today: the order shows as card due, staff key in the amount and tap Paid. Refunds are done on the machine. It is the fallback most likely to survive lost signal, if the provider's own offline mode is on and the machine isn't being driven by Hatch. Square advises reconnecting within 24 hours, with 72 as the limit. [[1]][s1] The costs are keying mistakes and slower queues, and no provider can collect Hatch's fee.

### Tap to Pay (a phone as the card machine)

It needs a native app, either Hatch's or the provider's. No route was found for an ordinary web page to read a card. **iPads can't do it.** [[178]][s178] Square doesn't support it on Android tablets [[179]][s179]; Stripe, SumUp and Adyen allow some. [[180]][s180] [[181]][s181] [[182]][s182] Visa bans it on unattended terminals [[172]][s172], which sits awkwardly with Viva.com's marketing of it for unattended checkouts. [[183]][s183]

In the UK, some cards must be inserted when the bank asks for a check. Tap to Pay can't do that, so the payment is declined. [[180]][s180] Stripe adds 10p each time [[15]][s15], making £10 cost 34p.

It isn't recommended for the kiosk. Three window trials would need no Hatch app: a web link that opens Square's own app [[184]][s184], Viva's server-driven phone app [[50]][s50], and Mollie's Tap app, which Mollie says a server can also drive. [[86]][s86] The Square link has no platform fee and no sandbox. [[185]][s185]

### Hosted payment page

**This is the best first version for phone orders** (judgement). Hatch asks the provider for a page, sends the customer there and waits for confirmation. No provider script loads on Hatch's pages, so Hatch's strict browser security policy barely changes. The card industry's script-attack condition doesn't apply to pages that redirect [[186]][s186], though its outside security scans still can. [[187]][s187]

Square offers this through `CreatePaymentLink` [[188]][s188], and it accepts Hatch's fee. [[189]][s189] Stripe, SumUp, Viva.com and Mollie have equivalents, so it fits Hatch's provider interface well.

Three rules matter:

1. Never start cooking because the browser came back. Wait for the provider's confirmation. [[190]][s190] [[191]][s191]
2. Close the provider's page when the order expires. SumUp's lasts 30 minutes [[192]][s192]; Stripe's can last 30 minutes to 24 hours. [[193]][s193] A Square link must be deleted to cancel the order. [[194]][s194]
3. If a payment lands late, accept the order or refund it, and tell the customer.

Banks may ask the customer to approve an online card payment, a check known as 3-D Secure. Hosted pages at Stripe and SumUp handle it. [[190]][s190] [[191]][s191] Small payments can be exempt, but the notes conflict on the figure: £25 in an FCA extract‡ [[195]][s195] and €30 on legislation.gov.uk, which warns that it omits FCA changes. [[196]][s196] The provider or bank decides, so Hatch need not build around it.

### Apple Pay

**On the provider's hosted page there is little or nothing to do.** Stripe needs no extra set-up [[197]][s197], SumUp handles the domain [[192]][s192], and Mollie only needs it switched on. [[198]][s198] Square supports wallets on its page. [[188]][s188] Viva.com has it on by default, except for some business types that include "miscellaneous food stores" [[199]][s199], so check each truck's category.

**Inside Hatch's own pages**, Apple requires every domain and subdomain showing the button to be registered. [[200]][s200] Each business has its own subdomain, so each needs registering:

| Provider | What each subdomain needs | Can Hatch automate it? |
|---|---|---|
| **Stripe** | Register it on that business's account [[201]][s201] | Yes |
| **Square** | Host Square's file, then register [[202]][s202] | Yes. A forum reply says registration is per application, not per seller [[203]][s203] |
| **Adyen** | Host Adyen's file, then register [[204]][s204] | Yes [[205]][s205] |
| **Mollie** | Host Mollie's file; name the domain with each request [[206]][s206] | Yes; no separate registration call |
| **SumUp** | Host the file; add the domain in the business's SumUp settings [[207]][s207] | No API found |
| **Dojo** | Host a file on every subdomain [[87]][s87] | Not established |
| **Viva.com** | Not public | Unknown |

None of the first five needs Hatch to have an Apple developer account for live payments. Going to Apple directly would mean an account, a merchant ID and certificates that expire. [[200]][s200] Apple also has a registration service for platforms, by application. [[208]][s208]

Watch for three traps. Two providers on one subdomain could clash, because both use the same file address (inference). Apple says the domain can't sit behind a proxy or redirect [[200]][s200], so test this on Hatch's Cloudflare set-up. And Square's documentation says Safari only [[209]][s209], although developers have made it work in Chrome in a way staff call "technically unsupported". [[210]][s210] On iPhones, Apple Pay works in Safari and other browsers generally. [[211]][s211] [[212]][s212]

### Google Pay

**On hosted pages it is included or switched on**, as with Apple Pay. [[213]][s213] [[192]][s192] [[188]][s188] It works in the main browsers over a secure connection. [[214]][s214] Google charges nothing itself. [[215]][s215]

**Inside Hatch's own pages**, Stripe uses the same registration as Apple Pay. [[213]][s213] Square's documentation mentions no registration. [[216]][s216] SumUp and Mollie need a Google merchant ID [[217]][s217] [[218]][s218], and Adyen says you must add each domain in Google's console yourself. [[219]][s219]

Google doesn't accept wildcards: each subdomain is listed separately, and above 50 you must contact them. [[220]][s220] It has a service for platforms, by request. [[221]][s221] Some Google Pay cards still need the bank's approval step. [[222]][s222]

One warning: Google Pay doesn't appear inside other apps' built-in browsers on iPhone. [[215]][s215] That affects links in social posts more than a QR code scanned with the camera.

### Payment links and QR-to-pay

This is the hosted page reached by a code. **Make a new code for each order.** A fixed code can't tell the kitchen who has paid. The kiosk shows the code, the customer pays on their phone, and the kiosk changes to Paid once the provider confirms.

It is a sensible backup when a card machine fails, though it needs the customer's own signal. A printed sticker should open the menu, not a payment page. No UK figures were found on how many people finish a QR payment at a counter.

### PayPal

PayPal is widely held: about six in ten UK adults, from a search extract.‡ [[223]][s223] Checkout costs 2.9% + 30p, or 59p on £10, against 39p for a card through Square. PayPal's QR rate for £10 and under is 2% + 5p, or 25p, but no API usable by a platform was confirmed. [[19]][s19] A platform fee needs PayPal's approval. [[126]][s126] Add it only if owners ask.

### Pay by Bank

The customer approves a transfer in their banking app. Stripe charges 0.5% + 20p [[14]][s14], or 25p on £10; Mollie 0.45% + 20p [[17]][s17], or 24.5p; GoCardless 1% + 20p [[224]][s224], or 30p (its general UK rate; no separate instant-payment price is shown).

It is 14p cheaper than Square online on £10, but **dearer than tapping a card in person until orders pass £16**. Moving 200 phone orders of £10 would save about £28, before the work of adding another provider.

There are no chargebacks, and Stripe allows refunds for 730 days. [[131]][s131] Customers get less protection than with a card.† [[225]][s225] A payment can be approved and still fail [[131]][s131], so wait for confirmation. Atoa doesn't support sole traders. [[226]][s226] Wonderful sells monthly bundles from £24 [[227]][s227], but no route for connecting many businesses was found.

Starting bank payments is a regulated activity, so a licensed provider must do it. [[228]][s228] [[229]][s229] One-tap repeat bank payments launched in June 2026, but shopping is a later phase with no date. [[230]][s230] Leave Pay by Bank until owners ask or Stripe or Mollie is added anyway.

### Revolut Pay

It suits only Revolut customers. Through Stripe it costs 1.5% + 20p [[14]][s14], or 35p on £10, and works with Stripe's platform product. [[231]][s231]

Direct from Revolut, the notes conflict. The February 2025 list shows 1% online and 0.5% in store. [[27]][s27] A later version of what appears to be the same document adds fixed amounts: 1% + 20p and 0.5% + 2p. [[232]][s232] This report uses the later one, giving 30p and 7p; Revolut's current price page would settle it. No way to connect many businesses directly was found. Consider it only if Stripe is added.

### Klarna and Clearpay

**Don't offer them.** Klarna costs 80p on £10 through Mollie (4.99% + 30p) or 85p through Stripe (4.99% + 35p); Clearpay costs 90p (6% + 30p). [[17]][s17] [[14]][s14] Clearpay also bans alcohol and pre-orders [[233]][s233], which order-ahead food might fall under. This type of credit has been regulated by the FCA since 15 July 2026. [[234]][s234]

### Cash

Cash has no card fee, but it isn't free. Banking £500 at a time costs about 2p to 16p per £10, depending on the bank; banking £100 at a time costs 6p to 30p.† [[235]][s235] [[236]][s236] Counting adds more. As an illustration, 20 minutes at the £12.71 minimum wage [[237]][s237] over 50 cash orders is about 8.5p each.

Cash was 8% of all UK payments in 2025 [[238]][s238] and 18.6% of retail transactions.† [[239]][s239] Small shops put it at 46% of in-person sales. [[240]][s240] These measure different things, and none covers food trucks. So cash always works without signal and has no card fee, but once banking and time are counted it can cost as much as the cheapest card rates.

Hatch should help with:

- an opening float, and money paid in or out with a reason
- cash given and change due
- a count at close before the expected total is shown, then the difference
- a record of who opened the drawer without a sale
- "cash to collect", so the kitchen doesn't start until staff have the money.

Square's cash drawer tool covers much of the same ground. [[241]][s241]

### Bank transfer links

Monzo's business link and QR are free and open to sole traders. [[242]][s242] No API was found, so Hatch can't confirm payment. Record these under "other", after staff check their own bank app, never the customer's screen. Starling's version is really a card payment at 1.6%, or 16p on £10. [[243]][s243]

### Gift cards and prepaid balances

**One business's own gift card, spent only with that business, is reasonable to offer.** The FCA's guidance treats it as paying in advance, though the text read dates from 2021. [[244]][s244] Square charges its normal fee when a card is sold and nothing when it is spent. [[245]][s245] A £50 online top-up costs 95p, or 19p per £10 spent. Hatch can't take a fee on Square gift card payments. [[246]][s246]

**Don't build a balance shared between trucks.** Money accepted by someone other than its issuer can be electronic money [[247]][s247], which is likely to be regulated and would break the rule that Hatch never holds money. VAT may be due when a voucher is sold or when it is spent, depending on type. [[248]][s248]

### Event wristbands and organiser tills

Some festivals ban a trader's own payment system. One 2026 guide requires the organiser's system for every sale, takes no cash and charges 1.25% + 5p, or 17.5p on £10. [[249]][s249] Another requires its own till for all sales and takes 22.5% of turnover. [[250]][s250] A third is wristband only. [[251]][s251] These are examples, not a survey.

No public API was found that would let Hatch plug in. Build an **"organiser's till" payment type**: phone and kiosk payment off, kitchen screen still on, and staff mark the sale as taken elsewhere. Owners must ask first, because some rules may require every order to be rung up on the organiser's till. There is also a risk of not being paid: traders lost takings when a cashless festival failed in 2014.† [[252]][s252]

The same payment type can cover crew meal vouchers and bank transfers.

## 5. Hatch's fee: one monthly statement, with provider collection as a bonus

### Provider collection against monthly invoice

| | Provider takes it from each payment | Monthly invoice |
|---|---|---|
| Card orders | Where supported | Yes |
| Cash and standalone machines | **No** | **Yes** |
| Works with every provider | No | Yes |
| Risk of not being paid | Very low | The main risk |
| Refunds | Rules differ by provider | One rule, on net takings |
| How it feels to the truck | Small, regular deductions | One visible bill |

**Recommended shape (judgement):** produce one monthly statement of the fee on all takings, less anything a provider has already collected. A truck taking only cards through a supported provider would usually owe nothing.

Square doesn't allow app fees on cash or outside payments. [[75]][s75] Don't recover the cash portion by raising the fee on card payments. It is hard to explain, and Square requires fees to be described clearly and accurately. [[253]][s253]

**Choose one refund rule.** Returning the fee in proportion is the simplest to defend. It is Square's default, and Stripe can do it on request. Mollie keeps the fee, so Hatch would credit it on the statement.

**Prefer arrangements where the payment is the business's own.** Square app fees, Stripe direct charges and Mollie's application fees work this way. Avoid Stripe "destination charges", where the money lands with the platform first and refunds and disputes come from its balance. [[143]][s143]

Referral and revenue-share schemes exist at Square, Stripe, SumUp, Teya, myPOS and Dojo‡, but no rates were published. [[254]][s254] [[144]][s144] [[255]][s255] [[256]][s256] [[257]][s257] [[258]][s258] Treat them as extra income, not a pricing plan. Among comparable UK services, monthly subscriptions are common, sometimes with a per-order amount. [[259]][s259] [[260]][s260] One street-food ordering service is reported to charge a percentage that falls as its subscription rises.‡ [[261]][s261]

### The UK rules in outline

- **Holding money.** Technical services that support payments are outside the payment rules if the supplier never comes into possession of the money. [[228]][s228] Hatch's model points to this exclusion. No FCA statement was found on a software platform whose fee is collected by a licensed provider.
- **Acting as an agent.** Hatch shouldn't rely on the separate "commercial agent" exclusion. The FCA says simply providing the technical means to order doesn't meet it (archived 2024 copy read). [[262]][s262] Acting for both sides points towards needing authorisation. [[263]][s263]
- **Card surcharges.** A business can't charge extra for paying by consumer card. [[264]][s264] A "service fee" on card orders alone looks like the same thing.
- **Prices shown to customers.** Unavoidable charges must be in the total price. [[265]][s265] The Competition and Markets Authority says an ordering platform should not add its own charge at the end of an order. [[266]][s266] The safest route is for the business to pay Hatch and set its menu prices to suit.
- **VAT.** HMRC says the VAT exemption for payments doesn't cover card processing services. [[267]][s267] Hatch's fee is therefore likely to be standard-rated software income. Registration is required above £90,000 of taxable turnover in 12 months. [[268]][s268]
- **Possible change.** The Treasury consulted on replacing the payment rules until 6 October 2026 and is still analysing replies. [[269]][s269]

### What needs a professional

**Payments lawyer:**

- Does the technical exclusion cover Hatch's exact flow, including a provider-collected fee and refunds started in Hatch?
- Does any provider contract make Hatch an agent, or a "payment facilitator" under card scheme rules?
- Does being paid to introduce businesses to a provider need anything more?
- Are Pay by Bank through a licensed provider, and per-business gift cards, outside Hatch's own responsibilities?

**Accountant:**

- Is the percentage quoted with or without VAT, and who issues which VAT invoice?
- How are refunded fees credited?
- How is referral income treated?
- How should gift card sales be handled for hot and cold food?

## 6. Still unknown: the questions and tests that could change the plan

### Tests, in priority order

1. **Square app fee on a live UK Terminal payment**, then a full and a partial refund.
2. **Square's hosted page** on a real iPhone and Android phone: Apple Pay, Google Pay, the return to Hatch, and a payment that lands after the order expires.
3. **Lost signal** during a machine payment: tablet off, machine off, then both. Confirm Hatch never charges twice or shows "failed" too early.
4. **Square Handheld** paired with Hatch in the UK.
5. **SumUp Solo on mobile data only**, outdoors, once enabled.
6. **Stripe's platform fee** on a simulated reader, if Stripe is chosen.
7. **Apple Pay on Hatch's own subdomains** through Cloudflare, only if the hosted page loses orders.

### Questions for providers, in priority order

| Provider | Ask |
|---|---|
| **Square** | Are Terminal app fees supported for UK sellers? Is a percentage of sales acceptable? Do the attended-kiosk conditions cover the Terminal? Does Mastercard accept this self-service use? Is the Handheld supported in the UK? When does the 1% Orders API charge apply? |
| **SumUp** | Will you enable `payments` access and mobile data for all our businesses? How long does it take, and what does it cost? Is kiosk use allowed? Can the Solo take an inserted card with PIN on this route? Does 2.5% cover checkouts we create? Is Plus a 12-month commitment? Would you collect a partner fee? |
| **Mollie** | Which machines can UK sole traders order? Do platform fees work for UK businesses, in person and online? Do sales work offline? What happens when a contactless card needs a PIN or must be inserted? What are the dispute fees? |
| **Stripe** | Does the S710's 4G work across the UK? Is a kiosk by a staffed window "semi-attended"? Can reader tips be used in the UK from a server? Is approval needed for a new platform? |
| **Viva.com** | Can a UK partner take a fee from UK businesses, in person and online? Which 4G machines work with the server route? What are the current online and dispute fees? |
| **Dojo** | What are the partner terms and the surcharge for integrated payments? |
| **Teya** | Does the £29.99 charge apply in closed months? What are the online, business and non-UK rates? |
| **PayPal** | Which machine works with Reader Connect, does it work over its SIM, and is approval needed? |
| **Revolut** | Is server-sent payment live for UK businesses, and what are today's fees? |
| **Ryft, Adyen** | What are the minimum monthly costs for a small platform? |

Also unresolved: whether Square's Mobile Payments SDK, its toolkit for native apps, is available in the UK. Its own page says yes [[171]][s171] and the hardware page leaves the UK out. [[34]][s34] This matters only if Hatch ever builds a native app. Square's kiosk hardware is similar: the price list shows a £99 Kiosk [[7]][s7], but the UK kiosk address shows the Square Stand. [[270]][s270] Neither affects the plan.

## 7. Sources, all checked on 22 December 2026

"Read" means the page or document was opened during the research. "Search extract only" means the page itself could not be read, so re-check it before relying on it. "Secondary source" means someone other than the provider or authority. "Forum reply" is not official documentation. 

| No. | Source | How it was checked |
|---|---|---|
| 1 | [Square UK help, offline mode](https://squareup.com/help/gb/en/article/7777-process-card-payments-with-offline-mode) | Read |
| 2 | [SumUp developers, reader compatibility](https://developer.sumup.com/terminal-payments/) | Read |
| 3 | [Stripe docs, server-driven set-up](https://docs.stripe.com/terminal/payments/setup-integration?terminal-sdk-platform=server-driven) | Read |
| 4 | [Square Terminal specifications](https://squareup.com/gb/en/hardware/terminal/specs) | Read |
| 5 | [SumUp Solo, UK page](https://www.sumup.com/en-gb/solo-card-reader/) | Read |
| 6 | [Stripe docs, S700 and S710](https://docs.stripe.com/terminal/readers/stripe-reader-s700-s710) | Read |
| 7 | [Square UK pricing](https://squareup.com/gb/en/pricing) | Read |
| 8 | [SumUp UK pricing](https://www.sumup.com/en-gb/pricing/) | Read |
| 9 | [Stripe UK pricing](https://stripe.com/gb/pricing) | Read |
| 10 | [Mollie UK, Tap](https://www.mollie.com/gb/products/pos-payments/tap-app) | Read |
| 11 | [Square UK fee schedule (updated 15 Oct 2026)](https://squareup.com/gb/en/legal/general/fees) | Read |
| 12 | [Square UK help, chargebacks](https://squareup.com/help/gb/en/article/3882-chargebacks-and-payment-disputes-overview) | Read |
| 13 | [Business Expert, SumUp review](https://www.businessexpert.co.uk/payment-processing/sumup-review/) | Secondary source |
| 14 | [Stripe UK payment method pricing](https://stripe.com/gb/pricing/local-payment-methods) | Read |
| 15 | [Stripe Terminal UK](https://stripe.com/gb/terminal) | Read |
| 16 | [Stripe UK payments pricing (including disputes)](https://stripe.com/gb/payments/pricing) | Read |
| 17 | [Mollie UK pricing](https://www.mollie.com/gb/pricing) | Read |
| 18 | [Zettle UK pricing](https://www.zettle.com/gb/pricing) | Read |
| 19 | [PayPal UK fees (1 Oct 2026)](https://www.paypal.com/uk/business/paypal-business-fees) | Read |
| 20 | [Viva.com UK pricing](https://www.viva.com/en-gb/pricing) | Search extract only |
| 21 | [Merchant Switch, Viva review (checked 1 Nov 2026)](https://www.merchantswitch.com/blog/viva-wallet-review-uk) | Secondary source |
| 22 | [Merchant Machine, Viva (uses a 2018 price list)](https://merchantmachine.co.uk/viva-wallet/) | Secondary source |
| 23 | [Business Expert, Dojo review (updated 16 Dec 2026)](https://www.businessexpert.co.uk/payment-processing/dojo-review/) | Secondary source |
| 24 | [Dojo fee schedule v2.1 (24 Aug 2026)](https://a.storyblok.com/f/267449/x/9d3fc1f107/dojo-fee-schedule-v2-1-august-2026.pdf) | Read |
| 25 | [Teya UK pricing](https://www.teya.com/en-gb/pricing) | Read |
| 26 | [myPOS UK pricing](https://www.mypos.com/en-gb/pricing-and-fees) | Read |
| 27 | [Revolut Business UK Basic fees (25 Feb 2025)](https://cdn.revolut.com/terms_and_conditions/pdf/business_fees_basic_2445b111_1.7.0_1740479107_en.pdf) | Read |
| 28 | [Adyen UK pricing](https://www.adyen.com/en_GB/pricing) | Read |
| 29 | [Worldpay UK mobile card machines](https://www.worldpay.com/en-GB/products/mobile-card-machines) | Read |
| 30 | [Ryft pricing](https://www.ryftpay.com/pricing) | Read |
| 31 | [takepayments card machines](https://www.takepayments.com/card-machines/) | Read |
| 32 | [SumUp UK payment plans](https://www.sumup.com/en-gb/payment-plans/) | Read |
| 33 | [Square Handheld specifications](https://squareup.com/gb/en/hardware/handheld/specs) | Read |
| 34 | [Square developers, in-person hardware options](https://developer.squareup.com/docs/in-person-payment-options) | Read |
| 35 | [SumUp UK card readers](https://www.sumup.com/en-gb/card-readers/) | Read |
| 36 | [SumUp developers, Cloud API](https://developer.sumup.com/terminal-payments/cloud-api/) | Read |
| 37 | [Stripe docs, ready-made Terminal apps](https://docs.stripe.com/terminal/payments/ready-made-apps) | Read |
| 38 | [Mollie, site summary file](https://www.mollie.com/llms.txt) | Read |
| 39 | [PayPal UK card readers](https://www.paypal.com/uk/business/pos-system/card-reader) | Read |
| 40 | [Zettle developers, integrations compared](https://developer.zettle.com/docs/payment-integrations/overview) | Read |
| 41 | [Zettle UK help, offline payments](https://www.zettle.com/gb/help/articles/7102116-offline-payments) | Read |
| 42 | [Teya UK card machines](https://www.teya.com/en-gb/card-machines) | Read |
| 43 | [Teya partner FAQ](https://docs.teya.com/poslink/faq.md) | Read |
| 44 | [myPOS Flex](https://www.mypos.com/en-gb/buy-card-machine/mypos-flex-666770/details) | Search extract only; the page itself returned "not found" on 22 December 2026 |
| 45 | [myPOS UK portable machines](https://www.mypos.com/en-gb/buy-card-machine/portable-card-machines) | Read |
| 46 | [myPOS UK, offline mode](https://mypos.com/en-gb/blog/payments/pos-offline-mode-everything-you-need-to-know) | Read |
| 47 | [Revolut UK card machines](https://www.revolut.com/en-GB/business/accept-payments/card-machines-sme/) | Search extract only |
| 48 | [Revolut help, offline mode](https://help.revolut.com/business/help/merchant-accounts/revolut-terminal/transactions-with-revolut-terminal/question-offline-mode-on-revolut-terminals/) | Search extract only |
| 49 | [Revolut developers, create payment intent](https://developer.revolut.com/docs/api/merchant/operations/create-payment-intent) | Read |
| 50 | [Viva.com developers, Cloud Terminal API](https://developer.viva.com/apis-for-point-of-sale/card-terminals-devices/rest-api/) | Read |
| 51 | [Adyen docs, terminal catalogue](https://docs.adyen.com/point-of-sale/user-manuals) | Read |
| 52 | [Adyen docs, offline payment](https://docs.adyen.com/point-of-sale/offline-payment) | Read |
| 53 | [SumUp UK payment terms](https://www.sumup.com/en-gb/terms/payment/) | Read |
| 54 | [Square UK payment terms](https://squareup.com/gb/en/legal/general/payment) | Read |
| 55 | [Business Expert, Square review](https://www.businessexpert.co.uk/payment-processing/square-review/) | Secondary source |
| 56 | [Financial Ombudsman decision DRN-5736453](https://www.financial-ombudsman.org.uk/decision/DRN-5736453.pdf) | Search extract only |
| 57 | [Stripe docs, payouts](https://docs.stripe.com/payouts) | Read |
| 58 | [Business Expert, Stripe review](https://www.businessexpert.co.uk/payment-processing/stripe-review/) | Secondary source |
| 59 | [Mollie pricing](https://www.mollie.com/pricing) | Read |
| 60 | [Mollie in-person payments terms](https://www.mollie.com/legal/in-person-payments-terms) | Read |
| 61 | [Zettle UK help, deposits](https://www.zettle.com/gb/help/articles/1084784-deposits) | Read |
| 62 | [Business Expert, Zettle review (Oct 2026)](https://www.businessexpert.co.uk/payment-processing/zettle-review/) | Secondary source |
| 63 | [Zettle UK help, refunds](https://www.zettle.com/gb/help/articles/1609699-refunds) | Read |
| 64 | [Trustpilot, Viva.com](https://www.trustpilot.com/review/viva.com?page=3) | Secondary source |
| 65 | [Mobile Transaction, Dojo review](https://www.mobiletransaction.org/dojo-review) | Secondary source |
| 66 | [myPOS UK other fees](https://www.mypos.com/en-gb/pricing-and-fees/fees) | Read |
| 67 | [Square developers, Terminal checkout features (tips)](https://developer.squareup.com/docs/terminal-api/additional-payment-checkout-features) | Read |
| 68 | [SumUp API specification](https://developer.sumup.com/openapi.json) | Read |
| 69 | [Stripe docs, tips on the reader](https://docs.stripe.com/terminal/features/collecting-tips/on-reader) | Read |
| 70 | [Dojo API v3 specification](https://docs.dojo.tech/api/v3/bundled.json) | Read |
| 71 | [Mollie docs, extra terminal features](https://docs.mollie.com/docs/additional-terminal-features) | Read |
| 72 | [Square developers, Terminal API overview](https://developer.squareup.com/docs/terminal-api/overview) | Read |
| 73 | [Square developers, Terminal payments](https://developer.squareup.com/docs/terminal-api/square-terminal-payments) | Read |
| 74 | [Square developers, sandbox testing](https://developer.squareup.com/docs/devtools/sandbox/testing) | Read |
| 75 | [Square developers, collecting application fees](https://developer.squareup.com/docs/payments-api/take-payments-and-collect-fees) | Read |
| 76 | [SumUp developers, testing](https://developer.sumup.com/terminal-payments/testing/) | Read |
| 77 | [SumUp developers, OAuth](https://developer.sumup.com/tools/authorization/oauth/) | Read |
| 78 | [Stripe docs, collecting card payments (server-driven)](https://docs.stripe.com/terminal/payments/collect-card-payment?terminal-sdk-platform=server-driven) | Read |
| 79 | [Stripe docs, Terminal refunds](https://docs.stripe.com/terminal/features/refunds?terminal-sdk-platform=server-driven) | Read |
| 80 | [Stripe docs, Terminal testing](https://docs.stripe.com/terminal/references/testing) | Read |
| 81 | [Stripe docs, OAuth for existing accounts](https://docs.stripe.com/connect/oauth-standard-accounts) | Read |
| 82 | [Mollie docs, integrating terminals](https://docs.mollie.com/docs/integrating-mollie-terminals) | Read |
| 83 | [Mollie reference, cancel payment](https://docs.mollie.com/reference/cancel-payment) | Read |
| 84 | [Mollie docs, refunds](https://docs.mollie.com/docs/refunds) | Read |
| 85 | [Mollie docs, testing in person](https://docs.mollie.com/docs/in-person-payments-testing) | Read |
| 86 | [Mollie docs, integrating in-person payments](https://docs.mollie.com/docs/integrating-in-person-payments) | Read |
| 87 | [Dojo developer docs](https://docs.dojo.tech/llms-full.txt) | Read |
| 88 | [Adyen docs, cloud integration](https://docs.adyen.com/point-of-sale/design-your-integration/choose-your-architecture/cloud) | Read |
| 89 | [Adyen docs, cancel](https://docs.adyen.com/point-of-sale/basic-tapi-integration/cancel-a-transaction) | Read |
| 90 | [Adyen docs, refunds](https://docs.adyen.com/point-of-sale/basic-tapi-integration/refund-payment/referenced) | Read |
| 91 | [Adyen docs, testing](https://docs.adyen.com/point-of-sale/testing-pos-payments) | Read |
| 92 | [Adyen docs, getting started on platforms](https://docs.adyen.com/platforms/get-started) | Read |
| 93 | [Viva.com developers, ISV programme](https://developer.viva.com/isv-partner-program/) | Read |
| 94 | [Ryft docs, in-person refunds](https://developer.ryftpay.com/documentation/get_started/in_person/refunds) | Read |
| 95 | [Ryft docs, in-person payments](https://developer.ryftpay.com/documentation/get_started/in_person/payments) | Read |
| 96 | [Ryft docs, in-person terminals API](https://developer.ryftpay.com/documentation/api/reference/openapi/in-person-terminals) | Read |
| 97 | [Ryft docs, start a terminal payment](https://developer.ryftpay.com/documentation/api/reference/openapi/in-person-terminals/inpersonterminalinitpayment) | Read |
| 98 | [Teya POSLink specification](https://docs.teya.com/apis/poslink/openapi.yaml) | Read |
| 99 | [Teya docs, POSLink authentication](https://docs.teya.com/poslink/authenticate.md) | Read |
| 100 | [Teya docs, certification](https://docs.teya.com/poslink/get-certified.md) | Read |
| 101 | [myPOS developers, ePOS API](https://developers.mypos.com/apis/epos) | Read |
| 102 | [myPOS developers, webhooks v2](https://developers.mypos.com/guides/webhooks) | Read |
| 103 | [myPOS developers, creating an integration](https://developers.mypos.com/guides/mypos-partner-create-integration) | Read |
| 104 | [myPOS developers, Identity API](https://developers.mypos.com/apis/identity) | Read |
| 105 | [Revolut developers, cancel payment intent](https://developer.revolut.com/docs/api/merchant/operations/cancel-payment-intent) | Read |
| 106 | [Revolut developers, refund order](https://developer.revolut.com/docs/api/merchant/operations/refund-order) | Read |
| 107 | [Revolut developers, push payments to Terminal](https://developer.revolut.com/blog/2025-12-01-push-payments-to-terminal) | Search extract only |
| 108 | [Zettle developers, Reader Connect WebSocket](https://developer.zettle.com/docs/payment-integrations/reader-connect/user-guides/create-a-websocket-connection) | Read |
| 109 | [Zettle developers, Reader Connect payments](https://developer.zettle.com/docs/payment-integrations/reader-connect/user-guides/make-payments) | Read |
| 110 | [Zettle developers, Reader Connect reference](https://developer.zettle.com/docs/payment-integrations/reader-connect/reference) | Read |
| 111 | [Square developer forum, Terminal app fee currencies (Jul 2024)](https://developer.squareup.com/forums/t/terminal-app-fee-is-there-a-list-of-supporting-currencies/17806) | Forum reply |
| 112 | [Square developer forum, UK platform thread (Oct 2026)](https://developer.squareup.com/forums/t/uk-marketplace-app-with-seller-payments-commission-and-monthly-subscriptions/28377) | Forum reply |
| 113 | [Stripe docs, Terminal with Connect](https://docs.stripe.com/terminal/features/connect?connect-charge-type=direct) | Read |
| 114 | [Stripe docs, direct charges](https://docs.stripe.com/connect/direct-charges) | Read |
| 115 | [Mollie docs, application fees](https://docs.mollie.com/docs/application-fees) | Read |
| 116 | [Mollie docs, Connect payments for platforms](https://docs.mollie.com/docs/connect-platforms-processing-payments) | Read |
| 117 | [Viva.com developers, Android sale request](https://developer.viva.com/apis-for-point-of-sale/card-terminal-apps/android-app/sale/) | Read |
| 118 | [Viva.com developers, FAQ on ISV terminal requests](https://developer.viva.com/viva-fiscalisation/greece/faq/) | Read |
| 119 | [Ryft docs, platform fee](https://developer.ryftpay.com/documentation/get_started/initiate_payments/platform_fee) | Read |
| 120 | [Ryft API reference](https://api-reference.ryftpay.com/) | Read |
| 121 | [Adyen docs, in-person payments on platforms](https://docs.adyen.com/platforms/in-person-payments) | Read |
| 122 | [Adyen docs, online split payments](https://docs.adyen.com/platforms/online-payments/split-transactions/split-payments-at-authorization.md) | Read |
| 123 | [Adyen docs, split refunds](https://docs.adyen.com/platforms/in-person-payments/split-transactions/split-refunds.md) | Read |
| 124 | [Adyen docs, transaction fees](https://docs.adyen.com/platforms/in-person-payments/transaction-fees) | Read |
| 125 | [PayPal developers, platforms overview](https://developer.paypal.com/platforms/overview) | Read |
| 126 | [PayPal developers, platforms, getting started](https://developer.paypal.com/platforms/get-started) | Read |
| 127 | [SumUp developers, Affiliate Keys](https://developer.sumup.com/tools/authorization/affiliate-keys/) | Read |
| 128 | [Worldpay developers, Split Payments](https://docs.worldpay.com/access/products/split-payments) | Read |
| 129 | [Teya online payments specification](https://docs.teya.com/apis/online-payments/openapi.yaml) | Read |
| 130 | [Revolut developers, create order](https://developer.revolut.com/docs/api/merchant/operations/create-order) | Read |
| 131 | [Stripe docs, Pay by Bank](https://docs.stripe.com/payments/pay-by-bank) | Read |
| 132 | [GoCardless partner guide](https://docs.gocardless.com/docs/partner-integrations/integration-guide.md) | Read |
| 133 | [Square developers, international payments](https://developer.squareup.com/docs/international-development/payments) | Read |
| 134 | [Square developer forum, Terminal app fee in Japan (Oct 2026)](https://developer.squareup.com/forums/t/app-fee-money-with-terminal-api-for-japan-jp-sellers-in-2026/28073) | Forum reply |
| 135 | [Square developers, monitoring Terminals](https://developer.squareup.com/docs/terminal-api/terminal-device-monitoring) | Read |
| 136 | [Square developer forum, Handheld with Terminal API (2025)](https://developer.squareup.com/forums/t/issues-with-new-handheld-device-and-terminal-api/23733) | Forum reply |
| 137 | [Square developers, payments pricing](https://developer.squareup.com/docs/payments-pricing) | Read |
| 138 | [Mollie news, Tap launches in the UK](https://www.mollie.com/news/mollie-launches-tap-uk) | Read |
| 139 | [Mollie UK, embedded in-person payments for platforms](https://www.mollie.com/gb/platforms/embedded-in-person-payments) | Read |
| 140 | [Mollie help, ordering a terminal](https://help.mollie.com/hc/en-gb/articles/16126306012306-How-do-I-order-a-terminal) | Search extract only |
| 141 | [Mollie docs, terminals](https://docs.mollie.com/docs/terminals) | Read |
| 142 | [Mollie docs, A920 Pro](https://docs.mollie.com/docs/a920-pro-terminal) | Read |
| 143 | [Stripe docs, Connect charge types](https://docs.stripe.com/connect/charges) | Read |
| 144 | [Stripe UK Connect pricing](https://stripe.com/gb/connect/pricing) | Read |
| 145 | [Ryft docs, fees](https://developer.ryftpay.com/documentation/overview/core_concepts/fees) | Read |
| 146 | [Viva.com UK, software vendors](https://www.viva.com/en-gb/vendor-solutions/software-vendors) | Read |
| 147 | [Open-source client for Viva's ISV API](https://github.com/QrCommunication/sdk-php-viva-isv) | Secondary source |
| 148 | [Adyen docs, split chargebacks](https://docs.adyen.com/platforms/online-payments/split-transactions/split-chargebacks.md) | Read |
| 149 | [Adyen general pricing](https://www.adyen.com/pricing) | Read |
| 150 | [Expert Market, Dojo review (Feb 2026)](https://www.expertmarket.com/uk/merchant-accounts/dojo-review) | Secondary source |
| 151 | [Mobile Transaction, Teya review (Feb 2025)](https://www.mobiletransaction.org/teya-review) | Secondary source |
| 152 | [Zettle UK help, the change of name](https://www.zettle.com/gb/help/articles/0383603-zettle-by-paypal-becomes-paypal-point-of-sale) | Read |
| 153 | [Zettle developers, Reader Connect](https://developer.zettle.com/docs/payment-integrations/reader-connect/overview) | Read |
| 154 | [Global Payments for Platforms, UK launch](https://platforms.globalpayments.com/en/blog/platforms-payments-in-uk/) | Read |
| 155 | [takepayments integrated payments](https://www.takepayments.com/integrated-payments/) | Read |
| 156 | [Global Payments developers, cloud integration](https://developer.globalpayments.com/docs/payments/in-store/cloud) | Read |
| 157 | [Lopay UK fees](https://support.lopay.com/en/articles/9116034-uk-fee-breakdown) | Read |
| 158 | [Lopay facts](https://lopay.com/en-gb/facts) | Read |
| 159 | [Flatpay UK pricing](https://www.flatpay.com/en-gb/pricing) | Read |
| 160 | [Tyl by NatWest pricing](https://www.tylbynatwest.com/card-machines/pricing-fees) | Read |
| 161 | [NatWest, Tyl pages](https://www.natwest.com/business/business-services/tyl/tyl-pricing.html) | Search extract only |
| 162 | [Barclaycard card readers](https://www.barclaycard.co.uk/business/accepting-payments/card-readers) | Read |
| 163 | [Clover UK](https://uk.clover.com/) | Read |
| 164 | [Clover developers, UK and Ireland](https://docs.clover.com/docs/ukireland-merchants) | Read |
| 165 | [Lloyds Cardnet card readers](https://www.lloydsbank.com/business/take-payments-with-cardnet/card-readers.html) | Search extract only |
| 166 | [Elavon UK embedded payments](https://www.elavon.co.uk/accept-payments/embedded-payments.html) | Read |
| 167 | [Checkout.com, in-person launch](https://www.checkout.com/newsroom/checkout-com-expands-into-in-person-payments) | Read |
| 168 | [NMI devices](https://www.nmi.com/developers/processors-devices/) | Read |
| 169 | [Dojo terms (trading name of Paymentsense)](https://a.storyblok.com/f/267449/x/b4e244cb23/terms-and-conditions-v2.pdf) | Search extract only |
| 170 | [Stripe support, attended and unattended use](https://support.stripe.com/questions/using-terminal-in-attended-semi-attended-and-unattended-retail-environments) | Read |
| 171 | [Square developers, Mobile Payments SDK](https://developer.squareup.com/docs/mobile-payments-sdk) | Read |
| 172 | [Visa Rules (24 Oct 2026)](https://usa.visa.com/dam/VCOM/download/about-visa/visa-rules-public.pdf) | Read |
| 173 | [Stripe docs, unattended readers](https://docs.stripe.com/terminal/unattended-readers) | Read |
| 174 | [Stripe docs, network transitions](https://docs.stripe.com/terminal/features/operate-offline/network-transitions) | Read |
| 175 | [Square reference, TerminalCheckout](https://developer.squareup.com/reference/square/objects/TerminalCheckout) | Read |
| 176 | [FCA instrument 2025/62, contactless](https://api-handbook.fca.org.uk/files/instrument/TECHNICAL%20STANDARD/FCA%202025/62-2026-03-19.pdf) | Read |
| 177 | [MoneySavingExpert, contactless limit (Mar 2026)](https://www.moneysavingexpert.com/news/2026/03/contactless-card-payment-limit/) | Secondary source |
| 178 | [Apple design guide, Tap to Pay on iPhone](https://developer.apple.com/design/human-interface-guidelines/tap-to-pay-on-iphone) | Read |
| 179 | [Square developers, Tap to Pay on Android](https://developer.squareup.com/docs/mobile-payments-sdk/android/tap-to-pay) | Read |
| 180 | [Stripe docs, Tap to Pay](https://docs.stripe.com/terminal/payments/setup-reader/tap-to-pay) | Read |
| 181 | [SumUp UK Tap to Pay](https://www.sumup.com/en-gb/tap-to-pay/) | Read |
| 182 | [Adyen docs, Android requirements](https://docs.adyen.com/point-of-sale/mobile-android/requirements) | Read |
| 183 | [Viva.com UK, unattended payments](https://www.viva.com/en-gb/businesses/unattended-payment-solutions) | Read |
| 184 | [Square developers, Point of Sale API from a web page](https://developer.squareup.com/docs/pos-api/build-mobile-web) | Read |
| 185 | [Square developers, Point of Sale API limits](https://developer.squareup.com/docs/pos-api/what-it-does) | Read |
| 186 | [PCI Council FAQ 1588](https://www.pcisecuritystandards.org/faqs/1588/) | Read |
| 187 | [PCI Council FAQ 1604](https://www.pcisecuritystandards.org/faqs/1604/) | Read |
| 188 | [Square developers, Checkout API](https://developer.squareup.com/docs/checkout-api) | Read |
| 189 | [Square developers, checkout options](https://developer.squareup.com/docs/checkout-api/optional-checkout-configurations) | Read |
| 190 | [Stripe docs, fulfilment](https://docs.stripe.com/checkout/fulfillment.md?ui=full-page) | Read |
| 191 | [SumUp developers, 3-D Secure](https://developer.sumup.com/online-payments/3ds/) | Read |
| 192 | [SumUp developers, Hosted Checkout](https://developer.sumup.com/online-payments/checkouts/hosted-checkout/) | Read |
| 193 | [Stripe reference, Checkout Sessions](https://docs.stripe.com/api/checkout/sessions/create.md) | Read |
| 194 | [Square developers, Checkout API pitfalls](https://developer.squareup.com/docs/checkout-api/common-pitfalls) | Read |
| 195 | [FCA technical standards, Article 16](https://handbook.fca.org.uk/techstandards/PS/2021/2021_01/chapter-iii/020.html) | Search extract only |
| 196 | [legislation.gov.uk, Article 16](https://www.legislation.gov.uk/eur/2018/389/article/16) | Read |
| 197 | [Stripe docs, Apple Pay](https://docs.stripe.com/apple-pay.md?platform=web) | Read |
| 198 | [Mollie docs, Apple Pay](https://docs.mollie.com/docs/apple-pay) | Read |
| 199 | [Viva.com developers, Apple Pay](https://developer.viva.com/payment-methods/digital-wallets/apple-pay/) | Read |
| 200 | [Apple, configuring your environment](https://developer.apple.com/documentation/applepayontheweb/configuring-your-environment) | Read |
| 201 | [Stripe docs, registering domains](https://docs.stripe.com/payments/payment-methods/pmd-registration?dashboard-or-api=api) | Read |
| 202 | [Square developers, register an Apple Pay domain](https://developer.squareup.com/reference/square/apple-pay-api/register-domain) | Read |
| 203 | [Square developer forum, one domain for many sellers](https://developer.squareup.com/forums/t/domain-6b6e62c2cf88-ngrok-app-is-misconfigured-for-apple-pay/11125?page=2) | Forum reply |
| 204 | [Adyen docs, Apple Pay](https://docs.adyen.com/payment-methods/apple-pay/web-component) | Read |
| 205 | [Adyen reference, add Apple Pay domains](https://docs.adyen.com/api-explorer/Management/3/post/merchants/%28merchantId%29/paymentMethodSettings/%28paymentMethodId%29/addApplePayDomains) | Read |
| 206 | [Mollie docs, Apple Pay on your own page](https://docs.mollie.com/docs/direct-integration-of-apple-pay) | Read |
| 207 | [SumUp developers, Apple Pay](https://developer.sumup.com/online-payments/apm/apple-pay/) | Read |
| 208 | [Apple, Web Merchant Registration API](https://developer.apple.com/documentation/applepaywebmerchantregistrationapi) | Read |
| 209 | [Square developers, Apple Pay](https://developer.squareup.com/docs/web-payments/apple-pay) | Read |
| 210 | [Square developer forum, Apple Pay outside Safari (Oct 2026)](https://developer.squareup.com/forums/t/apple-pay-in-chrome-and-other-non-safari-browsers-with-the-web-payments-sdk-apple-pay-js-sdk/28342) | Forum reply |
| 211 | [Apple Support, Apple Pay on the web](https://support.apple.com/en-us/102896) | Read |
| 212 | [WebKit, Safari 16](https://webkit.org/blog/13152/webkit-features-in-safari-16-0/) | Read |
| 213 | [Stripe docs, Google Pay](https://docs.stripe.com/google-pay.md?platform=web) | Read |
| 214 | [Google Pay, before you begin](https://developers.google.com/pay-wallet/products/payments/pay-api/web/guides/setup/before-you-begin) | Read |
| 215 | [Google Pay, FAQ](https://developers.google.com/pay-wallet/products/payments/pay-api/web/support/faq) | Read |
| 216 | [Square developers, Google Pay](https://developer.squareup.com/docs/web-payments/google-pay) | Read |
| 217 | [SumUp developers, Google Pay](https://developer.sumup.com/online-payments/apm/google-pay/) | Read |
| 218 | [Mollie docs, Google Pay on your own page](https://docs.mollie.com/docs/direct-integration-of-google-pay) | Read |
| 219 | [Adyen docs, Google Pay](https://docs.adyen.com/payment-methods/google-pay/web-component) | Read |
| 220 | [Google Pay, production access](https://developers.google.com/pay-wallet/products/payments/pay-api/web/guides/deploy/production-access) | Read |
| 221 | [Google Pay, Merchant API for platforms](https://developers.google.com/pay/merchant-api/overview) | Read |
| 222 | [Google Pay, authentication](https://developers.google.com/pay-wallet/products/payments/pay-api/web/guides/integrate/additional-features/sca) | Read |
| 223 | [S&P Global, UK digital economy 2026](https://www.spglobal.com/market-intelligence/en/news-insights/research/2026/02/state-of-the-uk-digital-economy-2026) | Search extract only |
| 224 | [GoCardless pricing](https://gocardless.com/pricing/) | Read |
| 225 | [MoneySavingExpert, Pay by Bank warning (Mar 2026)](https://www.moneysavingexpert.com/banking/pay-by-bank-warning) | Secondary source |
| 226 | [Atoa pricing](https://paywithatoa.com/gb/pricing) | Read |
| 227 | [Wonderful pricing](https://wonderful.co.uk/pricing) | Read |
| 228 | [Payment Services Regulations 2017, Schedule 1](https://www.legislation.gov.uk/uksi/2017/752/schedule/1) | Read |
| 229 | [TrueLayer docs, open banking permissions](https://docs.truelayer.com/docs/what-is-open-banking) | Read |
| 230 | [TrueLayer, recurring bank payments launch](https://truelayer.com/newsroom/announcements/pay-by-bank-challenges-card-on-file) | Read |
| 231 | [Stripe docs, Revolut Pay](https://docs.stripe.com/payments/revolut-pay) | Read |
| 232 | [Revolut Business Basic fees (v1.9.0, file stamped Dec 2025)](https://cdn.revolut.com/terms_and_conditions/pdf/business_fees_basic_2445b111_1.9.0_1765901470_en.pdf) | Read |
| 233 | [Stripe docs, Clearpay](https://docs.stripe.com/payments/afterpay-clearpay) | Read |
| 234 | [FCA, buy now pay later](https://www.fca.org.uk/consumers/buy-now-pay-later) | Read |
| 235 | [Whito, business cash deposit fees (Oct 2026)](https://whito.co.uk/business-banking/business-bank-account-cash-deposits-uk/) | Secondary source |
| 236 | [Starling sole trader fee schedule (Apr 2026)](https://www.starlingbank.com/docs/legal/account/starling-business-soletrader-account-schedule-and-rfc-apr-2026.pdf) | Read |
| 237 | [GOV.UK, minimum wage](https://www.gov.uk/national-minimum-wage-rates) | Read |
| 238 | [UK Finance, payment markets 2026](https://www.ukfinance.org.uk/system/files/2026-08/PaymentMarketsReport_2026Summary.pdf) | Read |
| 239 | [Retail Technology Innovation Hub, BRC payments survey](https://retailtechinnovationhub.com/home/2026/12/11/brc-payments-survey-uk-retailers-card-costs-climb-sharply-as-cash-remains-essential-for-many-shoppers) | Secondary source |
| 240 | [LINK, cash acceptance report](https://www.link.co.uk/media/a0knmcpw/link-cash-acceptance-report.pdf) | Read |
| 241 | [Square UK help, cash drawer sessions](https://squareup.com/help/gb/en/article/8344-start-and-end-a-cash-drawer-session) | Read |
| 242 | [Monzo Business, accepting payments](https://monzo.com/business-banking/accepting-payments) | Read |
| 243 | [Starling payment terms](https://www.starlingbank.com/docs/legal/payment-acceptance-terms-and-conditions.pdf) | Read |
| 244 | [FCA 2021/44, gift card guidance (2021 text)](https://api-handbook.fca.org.uk/files/instrument/2021/FCA_2021_44.pdf) | Read |
| 245 | [Square UK gift cards](https://squareup.com/gb/en/gift-cards) | Read |
| 246 | [Square developers, Gift Cards API](https://developer.squareup.com/docs/gift-cards/using-gift-cards-api) | Read |
| 247 | [Electronic Money Regulations 2011, reg. 2](https://www.legislation.gov.uk/uksi/2011/99/regulation/2) | Read |
| 248 | [HMRC, VAT on vouchers](https://www.gov.uk/government/publications/changes-to-the-vat-treatment-of-vouchers/vat-treatment-of-vouchers-from-1-january-2019) | Read |
| 249 | [A 2026 festival's food trader guide](https://www.shambalafestival.org/food-trader-guide) | Read |
| 250 | [A 2026 festival's trader application form](https://form.jotform.com/253438512363456) | Read |
| 251 | [A wristband-only festival's cash-free page](https://www.boomtownfair.co.uk/info/cash-free) | Read |
| 252 | [Access All Areas, cashless code of conduct (2014)](https://accessaa.co.uk/cashless-payment-code-of-conduct-proposed-following-festival-controversy/) | Secondary source |
| 253 | [Square UK developer terms](https://squareup.com/gb/en/legal/general/developers) | Read |
| 254 | [Square UK affiliate programme](https://squareup.com/gb/en/affiliate) | Read |
| 255 | [SumUp UK partners](https://www.sumup.com/en-gb/partner/) | Read |
| 256 | [Teya partners](https://www.teya.com/partner-with-teya) | Read |
| 257 | [myPOS UK partners](https://www.mypos.com/en-gb/become-a-partner) | Read |
| 258 | [Dojo partner programme](https://www.dojo.tech/partner-programme) | Search extract only |
| 259 | [Published price list of a UK order-and-pay service](https://storekit.com/pricing) | Read |
| 260 | [Published price list of a UK ordering platform](https://www.flipdish.com/gb/pricing) | Read |
| 261 | [GetApp listing for a street-food ordering service](https://www.getapp.com/all-software/a/orderguru/) | Search extract only |
| 262 | [FCA guidance PERG 15.5 (archived June 2024 copy)](https://www.handbook.fca.org.uk/handbook/PERG/15/5.html) | Read |
| 263 | [FCA, commercial agent exclusion](https://www.fca.org.uk/firms/commercial-agent-exclusion-cae) | Read |
| 264 | [Payment Surcharges Regulations 2012](https://www.legislation.gov.uk/uksi/2012/3110/data.htm) | Read |
| 265 | [Digital Markets, Competition and Consumers Act 2024, s.230](https://www.legislation.gov.uk/ukpga/2024/13/section/230) | Read |
| 266 | [CMA209, price transparency (18 Nov 2025)](https://www.gov.uk/government/publications/price-transparency-cma209) | Read |
| 267 | [HMRC VATFIN2450](https://www.gov.uk/hmrc-internal-manuals/vat-finance-manual/vatfin2450) | Read |
| 268 | [GOV.UK, register for VAT](https://www.gov.uk/register-for-vat) | Read |
| 269 | [HM Treasury, payment services consultation (2026)](https://www.gov.uk/government/consultations/modernising-payment-services-regulation) | Read |
| 270 | [Square UK hardware, kiosk address](https://squareup.com/gb/en/hardware/kiosk) | Read |

[s1]: https://squareup.com/help/gb/en/article/7777-process-card-payments-with-offline-mode
[s2]: https://developer.sumup.com/terminal-payments/
[s3]: https://docs.stripe.com/terminal/payments/setup-integration?terminal-sdk-platform=server-driven
[s4]: https://squareup.com/gb/en/hardware/terminal/specs
[s5]: https://www.sumup.com/en-gb/solo-card-reader/
[s6]: https://docs.stripe.com/terminal/readers/stripe-reader-s700-s710
[s7]: https://squareup.com/gb/en/pricing
[s8]: https://www.sumup.com/en-gb/pricing/
[s9]: https://stripe.com/gb/pricing
[s10]: https://www.mollie.com/gb/products/pos-payments/tap-app
[s11]: https://squareup.com/gb/en/legal/general/fees
[s12]: https://squareup.com/help/gb/en/article/3882-chargebacks-and-payment-disputes-overview
[s13]: https://www.businessexpert.co.uk/payment-processing/sumup-review/
[s14]: https://stripe.com/gb/pricing/local-payment-methods
[s15]: https://stripe.com/gb/terminal
[s16]: https://stripe.com/gb/payments/pricing
[s17]: https://www.mollie.com/gb/pricing
[s18]: https://www.zettle.com/gb/pricing
[s19]: https://www.paypal.com/uk/business/paypal-business-fees
[s20]: https://www.viva.com/en-gb/pricing
[s21]: https://www.merchantswitch.com/blog/viva-wallet-review-uk
[s22]: https://merchantmachine.co.uk/viva-wallet/
[s23]: https://www.businessexpert.co.uk/payment-processing/dojo-review/
[s24]: https://a.storyblok.com/f/267449/x/9d3fc1f107/dojo-fee-schedule-v2-1-august-2026.pdf
[s25]: https://www.teya.com/en-gb/pricing
[s26]: https://www.mypos.com/en-gb/pricing-and-fees
[s27]: https://cdn.revolut.com/terms_and_conditions/pdf/business_fees_basic_2445b111_1.7.0_1740479107_en.pdf
[s28]: https://www.adyen.com/en_GB/pricing
[s29]: https://www.worldpay.com/en-GB/products/mobile-card-machines
[s30]: https://www.ryftpay.com/pricing
[s31]: https://www.takepayments.com/card-machines/
[s32]: https://www.sumup.com/en-gb/payment-plans/
[s33]: https://squareup.com/gb/en/hardware/handheld/specs
[s34]: https://developer.squareup.com/docs/in-person-payment-options
[s35]: https://www.sumup.com/en-gb/card-readers/
[s36]: https://developer.sumup.com/terminal-payments/cloud-api/
[s37]: https://docs.stripe.com/terminal/payments/ready-made-apps
[s38]: https://www.mollie.com/llms.txt
[s39]: https://www.paypal.com/uk/business/pos-system/card-reader
[s40]: https://developer.zettle.com/docs/payment-integrations/overview
[s41]: https://www.zettle.com/gb/help/articles/7102116-offline-payments
[s42]: https://www.teya.com/en-gb/card-machines
[s43]: https://docs.teya.com/poslink/faq.md
[s44]: https://www.mypos.com/en-gb/buy-card-machine/mypos-flex-666770/details
[s45]: https://www.mypos.com/en-gb/buy-card-machine/portable-card-machines
[s46]: https://mypos.com/en-gb/blog/payments/pos-offline-mode-everything-you-need-to-know
[s47]: https://www.revolut.com/en-GB/business/accept-payments/card-machines-sme/
[s48]: https://help.revolut.com/business/help/merchant-accounts/revolut-terminal/transactions-with-revolut-terminal/question-offline-mode-on-revolut-terminals/
[s49]: https://developer.revolut.com/docs/api/merchant/operations/create-payment-intent
[s50]: https://developer.viva.com/apis-for-point-of-sale/card-terminals-devices/rest-api/
[s51]: https://docs.adyen.com/point-of-sale/user-manuals
[s52]: https://docs.adyen.com/point-of-sale/offline-payment
[s53]: https://www.sumup.com/en-gb/terms/payment/
[s54]: https://squareup.com/gb/en/legal/general/payment
[s55]: https://www.businessexpert.co.uk/payment-processing/square-review/
[s56]: https://www.financial-ombudsman.org.uk/decision/DRN-5736453.pdf
[s57]: https://docs.stripe.com/payouts
[s58]: https://www.businessexpert.co.uk/payment-processing/stripe-review/
[s59]: https://www.mollie.com/pricing
[s60]: https://www.mollie.com/legal/in-person-payments-terms
[s61]: https://www.zettle.com/gb/help/articles/1084784-deposits
[s62]: https://www.businessexpert.co.uk/payment-processing/zettle-review/
[s63]: https://www.zettle.com/gb/help/articles/1609699-refunds
[s64]: https://www.trustpilot.com/review/viva.com?page=3
[s65]: https://www.mobiletransaction.org/dojo-review
[s66]: https://www.mypos.com/en-gb/pricing-and-fees/fees
[s67]: https://developer.squareup.com/docs/terminal-api/additional-payment-checkout-features
[s68]: https://developer.sumup.com/openapi.json
[s69]: https://docs.stripe.com/terminal/features/collecting-tips/on-reader
[s70]: https://docs.dojo.tech/api/v3/bundled.json
[s71]: https://docs.mollie.com/docs/additional-terminal-features
[s72]: https://developer.squareup.com/docs/terminal-api/overview
[s73]: https://developer.squareup.com/docs/terminal-api/square-terminal-payments
[s74]: https://developer.squareup.com/docs/devtools/sandbox/testing
[s75]: https://developer.squareup.com/docs/payments-api/take-payments-and-collect-fees
[s76]: https://developer.sumup.com/terminal-payments/testing/
[s77]: https://developer.sumup.com/tools/authorization/oauth/
[s78]: https://docs.stripe.com/terminal/payments/collect-card-payment?terminal-sdk-platform=server-driven
[s79]: https://docs.stripe.com/terminal/features/refunds?terminal-sdk-platform=server-driven
[s80]: https://docs.stripe.com/terminal/references/testing
[s81]: https://docs.stripe.com/connect/oauth-standard-accounts
[s82]: https://docs.mollie.com/docs/integrating-mollie-terminals
[s83]: https://docs.mollie.com/reference/cancel-payment
[s84]: https://docs.mollie.com/docs/refunds
[s85]: https://docs.mollie.com/docs/in-person-payments-testing
[s86]: https://docs.mollie.com/docs/integrating-in-person-payments
[s87]: https://docs.dojo.tech/llms-full.txt
[s88]: https://docs.adyen.com/point-of-sale/design-your-integration/choose-your-architecture/cloud
[s89]: https://docs.adyen.com/point-of-sale/basic-tapi-integration/cancel-a-transaction
[s90]: https://docs.adyen.com/point-of-sale/basic-tapi-integration/refund-payment/referenced
[s91]: https://docs.adyen.com/point-of-sale/testing-pos-payments
[s92]: https://docs.adyen.com/platforms/get-started
[s93]: https://developer.viva.com/isv-partner-program/
[s94]: https://developer.ryftpay.com/documentation/get_started/in_person/refunds
[s95]: https://developer.ryftpay.com/documentation/get_started/in_person/payments
[s96]: https://developer.ryftpay.com/documentation/api/reference/openapi/in-person-terminals
[s97]: https://developer.ryftpay.com/documentation/api/reference/openapi/in-person-terminals/inpersonterminalinitpayment
[s98]: https://docs.teya.com/apis/poslink/openapi.yaml
[s99]: https://docs.teya.com/poslink/authenticate.md
[s100]: https://docs.teya.com/poslink/get-certified.md
[s101]: https://developers.mypos.com/apis/epos
[s102]: https://developers.mypos.com/guides/webhooks
[s103]: https://developers.mypos.com/guides/mypos-partner-create-integration
[s104]: https://developers.mypos.com/apis/identity
[s105]: https://developer.revolut.com/docs/api/merchant/operations/cancel-payment-intent
[s106]: https://developer.revolut.com/docs/api/merchant/operations/refund-order
[s107]: https://developer.revolut.com/blog/2025-12-01-push-payments-to-terminal
[s108]: https://developer.zettle.com/docs/payment-integrations/reader-connect/user-guides/create-a-websocket-connection
[s109]: https://developer.zettle.com/docs/payment-integrations/reader-connect/user-guides/make-payments
[s110]: https://developer.zettle.com/docs/payment-integrations/reader-connect/reference
[s111]: https://developer.squareup.com/forums/t/terminal-app-fee-is-there-a-list-of-supporting-currencies/17806
[s112]: https://developer.squareup.com/forums/t/uk-marketplace-app-with-seller-payments-commission-and-monthly-subscriptions/28377
[s113]: https://docs.stripe.com/terminal/features/connect?connect-charge-type=direct
[s114]: https://docs.stripe.com/connect/direct-charges
[s115]: https://docs.mollie.com/docs/application-fees
[s116]: https://docs.mollie.com/docs/connect-platforms-processing-payments
[s117]: https://developer.viva.com/apis-for-point-of-sale/card-terminal-apps/android-app/sale/
[s118]: https://developer.viva.com/viva-fiscalisation/greece/faq/
[s119]: https://developer.ryftpay.com/documentation/get_started/initiate_payments/platform_fee
[s120]: https://api-reference.ryftpay.com/
[s121]: https://docs.adyen.com/platforms/in-person-payments
[s122]: https://docs.adyen.com/platforms/online-payments/split-transactions/split-payments-at-authorization.md
[s123]: https://docs.adyen.com/platforms/in-person-payments/split-transactions/split-refunds.md
[s124]: https://docs.adyen.com/platforms/in-person-payments/transaction-fees
[s125]: https://developer.paypal.com/platforms/overview
[s126]: https://developer.paypal.com/platforms/get-started
[s127]: https://developer.sumup.com/tools/authorization/affiliate-keys/
[s128]: https://docs.worldpay.com/access/products/split-payments
[s129]: https://docs.teya.com/apis/online-payments/openapi.yaml
[s130]: https://developer.revolut.com/docs/api/merchant/operations/create-order
[s131]: https://docs.stripe.com/payments/pay-by-bank
[s132]: https://docs.gocardless.com/docs/partner-integrations/integration-guide.md
[s133]: https://developer.squareup.com/docs/international-development/payments
[s134]: https://developer.squareup.com/forums/t/app-fee-money-with-terminal-api-for-japan-jp-sellers-in-2026/28073
[s135]: https://developer.squareup.com/docs/terminal-api/terminal-device-monitoring
[s136]: https://developer.squareup.com/forums/t/issues-with-new-handheld-device-and-terminal-api/23733
[s137]: https://developer.squareup.com/docs/payments-pricing
[s138]: https://www.mollie.com/news/mollie-launches-tap-uk
[s139]: https://www.mollie.com/gb/platforms/embedded-in-person-payments
[s140]: https://help.mollie.com/hc/en-gb/articles/16126306012306-How-do-I-order-a-terminal
[s141]: https://docs.mollie.com/docs/terminals
[s142]: https://docs.mollie.com/docs/a920-pro-terminal
[s143]: https://docs.stripe.com/connect/charges
[s144]: https://stripe.com/gb/connect/pricing
[s145]: https://developer.ryftpay.com/documentation/overview/core_concepts/fees
[s146]: https://www.viva.com/en-gb/vendor-solutions/software-vendors
[s147]: https://github.com/QrCommunication/sdk-php-viva-isv
[s148]: https://docs.adyen.com/platforms/online-payments/split-transactions/split-chargebacks.md
[s149]: https://www.adyen.com/pricing
[s150]: https://www.expertmarket.com/uk/merchant-accounts/dojo-review
[s151]: https://www.mobiletransaction.org/teya-review
[s152]: https://www.zettle.com/gb/help/articles/0383603-zettle-by-paypal-becomes-paypal-point-of-sale
[s153]: https://developer.zettle.com/docs/payment-integrations/reader-connect/overview
[s154]: https://platforms.globalpayments.com/en/blog/platforms-payments-in-uk/
[s155]: https://www.takepayments.com/integrated-payments/
[s156]: https://developer.globalpayments.com/docs/payments/in-store/cloud
[s157]: https://support.lopay.com/en/articles/9116034-uk-fee-breakdown
[s158]: https://lopay.com/en-gb/facts
[s159]: https://www.flatpay.com/en-gb/pricing
[s160]: https://www.tylbynatwest.com/card-machines/pricing-fees
[s161]: https://www.natwest.com/business/business-services/tyl/tyl-pricing.html
[s162]: https://www.barclaycard.co.uk/business/accepting-payments/card-readers
[s163]: https://uk.clover.com/
[s164]: https://docs.clover.com/docs/ukireland-merchants
[s165]: https://www.lloydsbank.com/business/take-payments-with-cardnet/card-readers.html
[s166]: https://www.elavon.co.uk/accept-payments/embedded-payments.html
[s167]: https://www.checkout.com/newsroom/checkout-com-expands-into-in-person-payments
[s168]: https://www.nmi.com/developers/processors-devices/
[s169]: https://a.storyblok.com/f/267449/x/b4e244cb23/terms-and-conditions-v2.pdf
[s170]: https://support.stripe.com/questions/using-terminal-in-attended-semi-attended-and-unattended-retail-environments
[s171]: https://developer.squareup.com/docs/mobile-payments-sdk
[s172]: https://usa.visa.com/dam/VCOM/download/about-visa/visa-rules-public.pdf
[s173]: https://docs.stripe.com/terminal/unattended-readers
[s174]: https://docs.stripe.com/terminal/features/operate-offline/network-transitions
[s175]: https://developer.squareup.com/reference/square/objects/TerminalCheckout
[s176]: https://api-handbook.fca.org.uk/files/instrument/TECHNICAL%20STANDARD/FCA%202025/62-2026-03-19.pdf
[s177]: https://www.moneysavingexpert.com/news/2026/03/contactless-card-payment-limit/
[s178]: https://developer.apple.com/design/human-interface-guidelines/tap-to-pay-on-iphone
[s179]: https://developer.squareup.com/docs/mobile-payments-sdk/android/tap-to-pay
[s180]: https://docs.stripe.com/terminal/payments/setup-reader/tap-to-pay
[s181]: https://www.sumup.com/en-gb/tap-to-pay/
[s182]: https://docs.adyen.com/point-of-sale/mobile-android/requirements
[s183]: https://www.viva.com/en-gb/businesses/unattended-payment-solutions
[s184]: https://developer.squareup.com/docs/pos-api/build-mobile-web
[s185]: https://developer.squareup.com/docs/pos-api/what-it-does
[s186]: https://www.pcisecuritystandards.org/faqs/1588/
[s187]: https://www.pcisecuritystandards.org/faqs/1604/
[s188]: https://developer.squareup.com/docs/checkout-api
[s189]: https://developer.squareup.com/docs/checkout-api/optional-checkout-configurations
[s190]: https://docs.stripe.com/checkout/fulfillment.md?ui=full-page
[s191]: https://developer.sumup.com/online-payments/3ds/
[s192]: https://developer.sumup.com/online-payments/checkouts/hosted-checkout/
[s193]: https://docs.stripe.com/api/checkout/sessions/create.md
[s194]: https://developer.squareup.com/docs/checkout-api/common-pitfalls
[s195]: https://handbook.fca.org.uk/techstandards/PS/2021/2021_01/chapter-iii/020.html
[s196]: https://www.legislation.gov.uk/eur/2018/389/article/16
[s197]: https://docs.stripe.com/apple-pay.md?platform=web
[s198]: https://docs.mollie.com/docs/apple-pay
[s199]: https://developer.viva.com/payment-methods/digital-wallets/apple-pay/
[s200]: https://developer.apple.com/documentation/applepayontheweb/configuring-your-environment
[s201]: https://docs.stripe.com/payments/payment-methods/pmd-registration?dashboard-or-api=api
[s202]: https://developer.squareup.com/reference/square/apple-pay-api/register-domain
[s203]: https://developer.squareup.com/forums/t/domain-6b6e62c2cf88-ngrok-app-is-misconfigured-for-apple-pay/11125?page=2
[s204]: https://docs.adyen.com/payment-methods/apple-pay/web-component
[s205]: https://docs.adyen.com/api-explorer/Management/3/post/merchants/%28merchantId%29/paymentMethodSettings/%28paymentMethodId%29/addApplePayDomains
[s206]: https://docs.mollie.com/docs/direct-integration-of-apple-pay
[s207]: https://developer.sumup.com/online-payments/apm/apple-pay/
[s208]: https://developer.apple.com/documentation/applepaywebmerchantregistrationapi
[s209]: https://developer.squareup.com/docs/web-payments/apple-pay
[s210]: https://developer.squareup.com/forums/t/apple-pay-in-chrome-and-other-non-safari-browsers-with-the-web-payments-sdk-apple-pay-js-sdk/28342
[s211]: https://support.apple.com/en-us/102896
[s212]: https://webkit.org/blog/13152/webkit-features-in-safari-16-0/
[s213]: https://docs.stripe.com/google-pay.md?platform=web
[s214]: https://developers.google.com/pay-wallet/products/payments/pay-api/web/guides/setup/before-you-begin
[s215]: https://developers.google.com/pay-wallet/products/payments/pay-api/web/support/faq
[s216]: https://developer.squareup.com/docs/web-payments/google-pay
[s217]: https://developer.sumup.com/online-payments/apm/google-pay/
[s218]: https://docs.mollie.com/docs/direct-integration-of-google-pay
[s219]: https://docs.adyen.com/payment-methods/google-pay/web-component
[s220]: https://developers.google.com/pay-wallet/products/payments/pay-api/web/guides/deploy/production-access
[s221]: https://developers.google.com/pay/merchant-api/overview
[s222]: https://developers.google.com/pay-wallet/products/payments/pay-api/web/guides/integrate/additional-features/sca
[s223]: https://www.spglobal.com/market-intelligence/en/news-insights/research/2026/02/state-of-the-uk-digital-economy-2026
[s224]: https://gocardless.com/pricing/
[s225]: https://www.moneysavingexpert.com/banking/pay-by-bank-warning
[s226]: https://paywithatoa.com/gb/pricing
[s227]: https://wonderful.co.uk/pricing
[s228]: https://www.legislation.gov.uk/uksi/2017/752/schedule/1
[s229]: https://docs.truelayer.com/docs/what-is-open-banking
[s230]: https://truelayer.com/newsroom/announcements/pay-by-bank-challenges-card-on-file
[s231]: https://docs.stripe.com/payments/revolut-pay
[s232]: https://cdn.revolut.com/terms_and_conditions/pdf/business_fees_basic_2445b111_1.9.0_1765901470_en.pdf
[s233]: https://docs.stripe.com/payments/afterpay-clearpay
[s234]: https://www.fca.org.uk/consumers/buy-now-pay-later
[s235]: https://whito.co.uk/business-banking/business-bank-account-cash-deposits-uk/
[s236]: https://www.starlingbank.com/docs/legal/account/starling-business-soletrader-account-schedule-and-rfc-apr-2026.pdf
[s237]: https://www.gov.uk/national-minimum-wage-rates
[s238]: https://www.ukfinance.org.uk/system/files/2026-08/PaymentMarketsReport_2026Summary.pdf
[s239]: https://retailtechinnovationhub.com/home/2026/12/11/brc-payments-survey-uk-retailers-card-costs-climb-sharply-as-cash-remains-essential-for-many-shoppers
[s240]: https://www.link.co.uk/media/a0knmcpw/link-cash-acceptance-report.pdf
[s241]: https://squareup.com/help/gb/en/article/8344-start-and-end-a-cash-drawer-session
[s242]: https://monzo.com/business-banking/accepting-payments
[s243]: https://www.starlingbank.com/docs/legal/payment-acceptance-terms-and-conditions.pdf
[s244]: https://api-handbook.fca.org.uk/files/instrument/2021/FCA_2021_44.pdf
[s245]: https://squareup.com/gb/en/gift-cards
[s246]: https://developer.squareup.com/docs/gift-cards/using-gift-cards-api
[s247]: https://www.legislation.gov.uk/uksi/2011/99/regulation/2
[s248]: https://www.gov.uk/government/publications/changes-to-the-vat-treatment-of-vouchers/vat-treatment-of-vouchers-from-1-january-2019
[s249]: https://www.shambalafestival.org/food-trader-guide
[s250]: https://form.jotform.com/253438512363456
[s251]: https://www.boomtownfair.co.uk/info/cash-free
[s252]: https://accessaa.co.uk/cashless-payment-code-of-conduct-proposed-following-festival-controversy/
[s253]: https://squareup.com/gb/en/legal/general/developers
[s254]: https://squareup.com/gb/en/affiliate
[s255]: https://www.sumup.com/en-gb/partner/
[s256]: https://www.teya.com/partner-with-teya
[s257]: https://www.mypos.com/en-gb/become-a-partner
[s258]: https://www.dojo.tech/partner-programme
[s259]: https://storekit.com/pricing
[s260]: https://www.flipdish.com/gb/pricing
[s261]: https://www.getapp.com/all-software/a/orderguru/
[s262]: https://www.handbook.fca.org.uk/handbook/PERG/15/5.html
[s263]: https://www.fca.org.uk/firms/commercial-agent-exclusion-cae
[s264]: https://www.legislation.gov.uk/uksi/2012/3110/data.htm
[s265]: https://www.legislation.gov.uk/ukpga/2024/13/section/230
[s266]: https://www.gov.uk/government/publications/price-transparency-cma209
[s267]: https://www.gov.uk/hmrc-internal-manuals/vat-finance-manual/vatfin2450
[s268]: https://www.gov.uk/register-for-vat
[s269]: https://www.gov.uk/government/consultations/modernising-payment-services-regulation
[s270]: https://squareup.com/gb/en/hardware/kiosk
