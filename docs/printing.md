# Receipt printing reference

What our Star CloudPRNT printers can do, what Hatch uses today, and the numbers to design receipts with.
Written against the **Star mC-Print2** (the test printer), with notes where 80 mm printers (mC-Print3, TSP100IV)
differ. Code: `src/providers/printers/` (document model, the printer provider interface, and Star's provider in
`star/`: StarPRNT encoder, CloudPRNT protocol) and `src/modules/printing/` (jobs, receipt layouts, logos). Decision: D33.

Sources: Star *StarPRNT Command Specifications* Ver 1.3E (2023), Star *CloudPRNT Protocol Guide* (HTTP, 2.7.0),
Star mC-Print2 spec sheet and manual. Where this page says "not verified", it comes from the docs but hasn't been
seen on paper yet.

---

## 1. The hardware (mC-Print2)

| | |
|---|---|
| Paper | 58 mm thermal roll |
| Resolution | 203 dpi = **8 dots per mm** |
| Printable width | 48 mm = **384 dots** (80 mm printers: 72 mm = 576 dots) |
| Speed | up to 100 mm/s |
| Cutter | auto cutter (Hatch uses a partial cut) |
| Sensors | paper end, cover open (reported as status; see §6) |
| Connections | Ethernet (LAN models), USB; some models Bluetooth. CloudPRNT needs the network |
| DK port | drives a **cash drawer** or an external **buzzer** |
| USB host ports | barcode scanner (e.g. Star BCR-POP1), customer display (Star SCD222), mC-Sound buzzer |
| Built-in buzzer | none: beeps need mC-Sound or a DK-port buzzer |
| Firmware | update with Star's mC-Print Utility app. **3.5 or later** is needed for the job headers Hatch uses for beeps and the cash drawer; Star's cloud services want 3.8.2+ |

---

## 2. Text

### Characters per line

The receipt is laid out in characters. Font A is the normal font; font B is smaller.

| Text | mC-Print2 (58 mm) | 80 mm printers |
|---|---:|---:|
| Font A, normal size (12×24 dots) | **32** | 48 |
| Font A, double size (`size: 2`) | 16 | 24 |
| Font A, triple size (`size: 3`) | 10 | 16 |
| Font B, small (`small: true`, 8×16 dots) | **48** | 72 |

Size multiplies width and height together. StarPRNT allows up to 6× (and width and height separately); Hatch uses
1–3× and keeps them equal.

### Styles (all supported in Hatch)

| Style | Document field | StarPRNT |
|---|---|---|
| Bold | `bold` | ESC E / ESC F |
| Underline | `underline` | ESC - n |
| Inverted (white on black) | `invert` | ESC 4 / ESC 5 |
| Left / centre / right | `align` | ESC GS a n |
| Double / triple size | `size` | ESC i n1 n2 |
| Small font | `small` | ESC RS F n |

Available in StarPRNT but not used yet: upside-down printing (SI / DC2), line spacing (ESC z, ESC 0, ESC J),
character spacing (ESC SP n), left margin and print area (ESC l, ESC GS A, ESC GS R), tab stops, page mode
(printing in boxes, rotated text).

### Characters and symbols

Jobs are sent as **UTF-8** with Latin given priority (ESC GS ) U). £ and accented letters (é, ñ, ü) print. The
test slip includes € and curly quotes ‘ ’ to check those on paper; until checked, prefer straight quotes and "EUR".
Emoji won't print.

---

## 3. Layout blocks (Hatch's `PrintDocument`)

A receipt is a list of blocks (`src/providers/printers/document.ts`). Core builds them; the printer provider lays
them out for the paper and encodes them, so one design works on 58 mm and 80 mm.

| Block | What it prints |
|---|---|
| `text` | A paragraph, word-wrapped to the line, with the styles above; `indent` moves every line in |
| `row` | Left text and right text on one line ("2 x Burger ..... £9.00"); the left side wraps, the right stays on the last line |
| `rule` | A full-width line of `-`, `=`, `*`, `.` or any character |
| `feed` | Blank lines |
| `image` | A black-and-white picture (logo), centred; carries a 384-dot and a 576-dot version |
| `qr` | QR code (model 2), cell size 1–8 dots |
| `barcode` | Code 128 with its text underneath |
| `pdf417` | PDF417 2D code (up to 1024 bytes) |
| `buzzer` | Beeps at the start (if before any printing) or end (1–3) |
| `cut` | Partial cut, after feeding the paper clear of the cutter |

Plus `openDrawer` on the document: open the cash drawer when the job prints.

---

## 4. Pictures and logos

- **How they print:** 1-bit raster (each dot black or white) with ESC GS S, sent in bands of up to 256 rows. The
  printer allows up to 1024 dots wide and 65,535 rows; the paper limits the width to 384 dots (58 mm).
- **Greys and photos** are dithered (patterns of dots). That suits photos, but crisp logos look best as solid black
  on white. Hatch picks **Solid** or **Shaded** from the picture; the owner can choose the other.
- **The logo** (Admin → Settings → Business details, D88): one upload for screens and receipts. The browser
  works out how dark is dark, prints a dark background the other way round, and converts it to black and white at 384 and 576 dots wide (at most 240 dots ≈ 30 mm tall on 80 mm paper,
  160 dots ≈ 20 mm on 58 mm) and shows exactly what will print. Printing → **Logo top / Logo bottom** place it.
- **Design tips:** wide and short works best (a 3:1 logo is about 16 mm tall on 58 mm paper). Thin lines under 2
  dots (0.25 mm) may break up; text in a logo under about 2 mm tall won't be readable.
- **Not used yet:** logos stored in the printer's memory (StarPRNT "NV logos", ESC GS ( L). Faster for big logos,
  but they have to be loaded into each printer; sending the picture with each job is simpler and always current.
  CloudPRNT can also take a whole job as a PNG (`image/png`), which would let a receipt be designed as a picture.

---

## 5. Codes

| Code | Use | Notes |
|---|---|---|
| QR (model 2) | Links: order tracking, reviews, Wi-Fi, menus | Cell size 1–8 dots; Hatch prints at 4–5. Error correction M |
| PDF417 | Long data for scanners | ECC level 2, 2-dot modules; size chosen by the printer |
| Code 128 | Order numbers, vouchers | Text printed underneath. 2-dot bars so a ~10 character code fits 58 mm; long codes will be cut off |
| Also available | UPC-A, UPC-E, EAN-8, EAN-13, Code 39, Code 93, ITF, NW-7 | Not wired up; add when a use appears |

Always check a printed code with the actual scanner (Star's own advice).

---

## 6. CloudPRNT (how the printer talks to Hatch)

The printer **polls** Hatch; Hatch never connects to the printer. So it works behind any router, with no ports opened.

1. **POST** `/api/printers/star/<printer key>` every few seconds (printers set up before printer providers use
   `/api/cloudprnt/<printer key>`, which still works) (poll interval set on the printer; 5 s is a good
   value). Sends its MAC address and status. Hatch answers `jobReady` with a job token when there's something to
   print.
2. **GET** the job, in a format it chooses from Hatch's list. Hatch offers **StarPRNT** (full control) and plain
   text as a fallback. The printer also accepts `image/png`, `image/vnd.star.png` and `application/vnd.star.starprntcore`.
3. **DELETE** to report the result: `200 OK` printed; `510`–`521` couldn't print (wrong format, too big,
   download timed out). Hatch retries up to 3 times.

**Jobs that don't print** (#51): a job fetched 3 times without a result, or one that can't be laid out, is failed
and reported, and the next one prints. A receipt not printed within **15 minutes** is dropped rather than printed
late (a printer that was off overnight doesn't print yesterday's orders); one problem says how many. Print jobs are
deleted after **a week** (scheduled job "Clear old print jobs").

**Job headers** (firmware 3.5+, with `X-Star-UseDeviceCommand: true`):

| Header | Values | Hatch uses it for |
|---|---|---|
| `X-Star-Buzzerstartpattern` / `X-Star-Buzzerendpattern` | 1–3 | Beeps before / after the receipt |
| `X-Star-CashDrawer` | `start`, `end`, `none` | Opening the drawer for cash orders (Printing → Open cash drawer) |
| `X-Star-Cut` | `full`, `partial`, `none` (+ `feed=true`) | `none; feed=false` on StarPRNT jobs that have their own cut: otherwise the printer cuts again at the end, and with `none` alone it still feeds (seen on the mC-Print2) |
| `X-Star-ImageDitherPattern` | `fs` (default), `none` | Only for PNG jobs |

**Asking the printer things** (`clientAction`): `ClientType` (model), `ClientVersion` (firmware), `Encodings`
(formats), `PageInfo` (paper and print width in mm, dots per mm), `GetPollInterval`, `SetID` (a name stored in the
printer), `SetPostUrl` (move it to another address; 3.5+). Hatch asks for model, version and formats once.

**Status codes** the printer reports (shown on the KDS when there's a problem):

| Code | Meaning |
|---|---|
| 200 | OK |
| 211 | Paper low (still prints) |
| 410 | Out of paper |
| 420 | Cover open |
| 510 / 511 / 512 | Couldn't use the job (format, decoding, version) |
| 520 | Timed out downloading the job |
| 521 | Job too large |
| 1000 / 1001 | Hatch's reply wasn't valid (a bug on our side) |

---

## 7. Accessories through CloudPRNT (not built yet)

| Accessory | How it works | Ideas |
|---|---|---|
| **Customer display** (Star SCD222 on the printer's USB) | Hatch puts a `display` message in its poll reply: text with `[cls]`, `[nl]`, or a picture from a URL | Show the order total or "Order 42 ready" to customers at the window |
| **Barcode scanner** (BCR-POP1 or 2D scanners on USB) | Hatch claims the reader in its poll reply; scans arrive in the next poll | Scan a receipt's code on the KDS to mark it collected; scan vouchers |
| **Cash drawer** (DK port) | `X-Star-CashDrawer` job header | Built: opens with cash-order receipts when switched on |
| **Buzzer** (mC-Sound on USB, or DK-port buzzer) | Buzzer job headers | Built: Printing → Buzzer start / end |

---

## 8. What Hatch prints today

- **Order receipt** (`src/modules/printing/receipt.ts`): optional logo, the business's header, "ORDER 42" in triple size,
  customer name, brand · channel · time, items with their codes (when switched on), extras ("+ Bacon") and prices (when the KDS shows prices), note, TOTAL, how it
  was paid (inverted "CASH DUE £x" for cash), the business's footer, optional bottom logo, cut. Copies and beeps from Printing settings.
- **Preview** (#53, D79): the receipt settings and each order show the receipt on screen, from the same lines.
- **Test slip**: everything on this page, for checking a printer.
- **Claim slip**: the 4-digit code a new printer prints so staff can accept it on the KDS.

**To do for receipt design:** compare with the legacy receipt (tips, time slots, extras plugins changed it), a
separate kitchen and customer copies, VAT lines for
VAT-registered businesses, QR codes for order tracking, NV logos if large logos prove slow.
