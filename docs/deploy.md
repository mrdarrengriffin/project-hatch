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
| Addresses | `localhost`, `<slug>.localhost` | `<business>.<domain>`, `console.<domain>` |

The domain is never written in the repo: every test-mode command needs `TEST_DOMAIN=<domain>` set, and refuses to
run without it. Every business is a subdomain of it (`demo.<domain>`, and the Console at `console.<domain>`).

### First time

1. **Sign in to Cloudflare:** `npx cf auth login` (opens the browser). `npx cf auth whoami` checks it.
2. **The domain** must be a zone on the Cloudflare account. Add a **wildcard DNS record** for it: name `*`, type
   `AAAA`, value `100::`, **proxied** (orange cloud). The Worker route answers every subdomain; the record only makes
   the names resolve.
3. **Rehearse:** `TEST_DOMAIN=<domain> npx cf deploy --mode test --dry-run` builds and lists the bindings without
   uploading anything.
4. **Deploy:** `TEST_DOMAIN=<domain> npx cf deploy --mode test`. The first deploy creates the database, bucket and
   session store, and adds the route `*.<domain>/*`.
5. **Tables:** find the new database's id with `npx cf d1 list`, then
   `npx cf d1 migrations apply <database id>` (without `--local` it is the remote database).
6. **The demo business:** `node scripts/test-site-seed.ts` writes the demo seed with **new random passwords** (the
   seed's own password is in this public repo) and prints them once; keep them. Then
   `npx cf d1 migrations apply <database id> --dir .cloudflare/test-site-seed --table seed_migrations`.
   Never load `scripts/seed/0002_console.sql` here: its Console password is public too.
7. **A Console login:** `node scripts/console-user.ts <email> "<name>"` prints the SQL and a password, once; run it
   with `npx cf d1 query <database id> --sql "<the SQL>"`.
8. **Check:** `https://console.<domain>`, `https://demo.<domain>/admin`, a kiosk paired from Devices, the kitchen
   display, a simulated payment, and Console → Logs.

Menu photos aren't in the seed (they were uploaded locally), so the demo's items start without photos. Upload some
in the admin.

### Optional secrets

Set with `npx cf workers secrets update <NAME>` (it asks for the value; never put one in a file in the repo):

- `SQUARE_TOKEN_KEY` (`openssl rand -base64 32`): needed before connecting any card provider in Settings → Payments.
  Not needed for simulated payments.
- `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_TOKEN`: AI photos and translation suggestions (D52, D65).
- Square's app secrets (D34): only to try connecting Square from the test site.

### After that

`TEST_DOMAIN=<domain> npx cf deploy --mode test` deploys the current code. When a change adds a migration, apply it
first (step 5): the code expects its tables.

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
