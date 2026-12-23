# Deploying

Hatch is one Worker (D2). So far there is one place it runs on Cloudflare: the **test site** (#43, D67), for trying
Hatch away from a development machine. It runs on simulated payments. Production comes later and will get its own
mode.

## The test site

`npx cf … --mode test` uses the test setup in `cloudflare.config.ts`:

| | Local (no mode) | Test site (`--mode test`) |
|---|---|---|
| Worker | `hatch` (local only) | `hatch-test` |
| Database (D1) | local, placeholder id | `hatch-test`, created by the first deploy |
| Photos (R2) | local `hatch-media` | `hatch-test-media`, created by the first deploy |
| Sessions (KV) | local | created by the first deploy |
| Payments | simulated | simulated (Approve / Decline on the kiosk) |
| Addresses | `localhost`, `<slug>.localhost`, `console.localhost` | every subdomain: `console.<domain>` and `<slug>.<domain>`, except those kept for a dev machine (below) |
| Secrets | `.dev.vars` | none declared: no card provider or AI keys |

The domain is never written in the repo: every test-mode command needs `TEST_DOMAIN=<domain>` and refuses to run
without it. The site turns crawlers
away (`robots.txt` and `x-robots-tag`).

**Addresses kept for a dev machine.** If the domain also has a tunnel to a dev machine (a proxied wildcard DNS record),
keep a few exact addresses for it: in the dashboard, the domain → Workers Routes → Add route, one per address
(`demo.<domain>/*`), with Worker set to **None**. An exact route beats the wildcard one, so those carry on to the
tunnel. Keep `demo` and `taco-van` (the seed's businesses) and `auth` (card providers' returns to the dev machine). The
dev Console is at `console.localhost`. Hatch knows nothing about these: a test-site business given one of those slugs
just can't be reached. **Keep Cloudflare Access on every address that reaches the dev machine, the bare domain
included:** its logins are public and the dev server hands out source files.

**Crawlers and scrapers** are blocked in Cloudflare for the whole domain: a WAF custom rule (known bots and scraping
tools, everywhere but `/api/` and `/robots.txt`) and Block AI bots. Bot Fight Mode stays off: it can stop receipt
printers. This turns away crawlers that say what they are; one pretending to be a browser can still read a public
menu.

### First time

1. **Sign in to Cloudflare:** `npx cf auth login` (opens the browser). `npx cf auth whoami` checks it.
2. **R2** must be switched on for the account, once, in the dashboard (R2 → enable; free up to 10 GB, Cloudflare asks
   for a payment method). Then `npx cf r2 buckets create --name hatch-test-media`.
3. **The domain** must be a zone on the account, its names proxied (orange cloud). A proxied wildcard record that
   already exists (such as a tunnel's) is enough: Worker routes take the named addresses before it.
4. **Rehearse:** `TEST_DOMAIN=<domain> npx cf deploy --mode test --dry-run` builds and lists
   the bindings without uploading anything.
5. **Deploy:** the same without `--dry-run`. The first deploy creates the database and session store and adds the
   routes.
   If a first deploy fails partway, it may leave an empty session store (KV namespace `hatch-test-session`) behind,
   and the next deploy then fails with "a namespace with this … title already exists": delete that empty namespace
   (`npx cf kv namespaces delete <id> --force`) and deploy again. Once a deploy succeeds, later ones reuse it.
   If the domain is behind Cloudflare Access (Zero Trust), Access asks for its own sign-in before Hatch's; a business
   shown to someone outside it needs an Access bypass for its address.
6. **Tables:** find the new database's id with `npx cf d1 list`, then
   `npx cf d1 migrations apply <database id>` (without `--local` it is the remote database).
7. **A Console login:** `node scripts/console-user.ts <email> "<name>"` prints the SQL and a password, once; run it
   with `npx cf d1 query <database id> --sql "<the SQL>"`. Never load `scripts/seed/0002_console.sql` here: its
   password is public.
8. **Businesses:** add each in the Console at `https://console.<domain>`; its address works at once. For the made-up
   demo business instead, `node scripts/test-site-seed.ts` writes the demo seed with new random passwords and prints
   them once; apply it with
   `npx cf d1 migrations apply <database id> --dir .cloudflare/test-site-seed --table seed_migrations`. Its slug is
   `demo`, so don't also keep that address for a dev machine.
9. **Check:** the Console, the business's admin, a kiosk paired from Devices, the kitchen display, a simulated
   payment, and Console → Logs.

### Optional secrets

The test site declares none. To try a card provider or AI there, set them with
`TEST_DOMAIN=<domain> npx cf workers secrets update <NAME> --mode test`, in a terminal of your
own (it asks for the value; never put one in a file in the repo). The secret works at once, with no redeploy:

- `SQUARE_TOKEN_KEY` (`openssl rand -base64 32`): needed before connecting any card provider in Settings → Payments.
  Not needed for simulated payments.
- `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_TOKEN`: AI photos and translation suggestions (D52, D65).
- Square's app secrets (D34): only to try connecting Square from the test site.

### After that

`TEST_DOMAIN=<domain> npx cf deploy --mode test` deploys the current code. When a change adds
a migration, apply it first (step 6): the code expects its tables. Builds leave out the design lab (`public/lab/`).

## Production (before the first deploy)

Production is the default mode (`npx cf deploy` with no `--mode`). Not done yet; the checklist, from the audit (#25,
#52):

1. **Payments are live.** Every build except the dev server, the test site and a local build made with
   `SIMULATE_PAYMENTS=yes` takes real card payments, and the simulator's route answers 404 (#52 A1). Set the Square
   secrets and `SQUARE_TOKEN_KEY` before connecting a business.
2. **Squash the migrations** to one fresh start (as D27 did), since none has reached production: delete `migrations/`,
   `npm run db:generate -- --name init`, then `npm run db:reset:local` and run the tests. The test site's database is
   then recreated from the new start (export anything worth keeping first).
3. **The database id**: create it (`npx cf d1 create hatch`) and put its id in `cloudflare.config.ts` in place of
   the placeholder.
4. **Before every migration after that**: note the time (or a Time Travel bookmark: `npx cf d1 time-travel`), then
   apply migrations, then deploy. To roll back, deploy the previous version (Cloudflare keeps them) and, if a
   migration has to be undone, restore the database to that moment with Time Travel (any moment in the last 30
   days).
5. **Photos** live in the R2 bucket `hatch-media`: copy it somewhere else from time to time; R2 doesn't keep old
   versions.
6. **Console sign-in**: every platform user adds two passkeys (Your account) and turns their password off (D77) before
   the Console is reachable from the internet. Locked out: `node scripts/console-user.ts --reset <email>` prints the SQL
   and a new password; run it like the first login's.
7. **`SECURITY.md`** is in place (private reports through GitHub); #25 stays public.

To try a production build locally with pretend payments: `SIMULATE_PAYMENTS=yes npm run build && npm run preview`.

Security, set once on the production domain's zone (D74, D75; the test site's has them):
- Always Use HTTPS, minimum TLS 1.2, HSTS (start at 30 days).
- Two-step sign-in on every GitHub, Cloudflare, Square and email account that can reach it.
- An AI security review of the release and of the live site, and an outside tester before the first real customer.

## A legacy client's menu on the test site

To show a client their own menu in Hatch, the legacy importer (#9, first pass) copies a WooCommerce site's catalogue
into a business: items (Single/Double products become one item with sizes), extra lists with their prices, categories,
allergens, costs, photos, the logo, and one menu per legacy location. It never reads orders, customers or staff.
Everything it writes holds the client's menu, so it stays in git-ignored folders; never commit it.

1. In the test site's Console, add the business (it makes the brand, a location, statuses and the owner's invite).
   Its id is in the address of its Console page.
2. `node scripts/legacy-import/index.ts --dump <site.sql> --uploads <wp-content/uploads> --tenant <business id> --bucket hatch-test-media`
   (the dump and an unzipped `wp-content/uploads` from the site's backup, kept outside the repo). It prints what it
   made and anything it guessed.
3. `npx cf d1 migrations apply <database id> --dir .cloudflare/legacy-import/<business id>/import --table legacy_imports`
4. `.cloudflare/legacy-import/<business id>/upload.sh` uploads the photos (with `--local` it fills this machine's
   bucket instead).
