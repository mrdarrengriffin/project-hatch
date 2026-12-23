// Legacy importer, first pass (#9): a WooCommerce site's catalogue into an existing Hatch business. Never reads
// orders, customers or staff. The output holds the client's menu, so it goes to a git-ignored folder, never the repo.
//
//   node scripts/legacy-import/index.ts --dump <site.sql> --uploads <wp-content/uploads> --tenant <business id>
//
// Make the business in the Console first (it sets up the brand, a location, statuses and the owner's invite); its
// id is in the address of its Console page. Then, in the output folder (default .cloudflare/legacy-import/<id>):
//   import/0001_catalogue.sql  apply with: npx cf d1 migrations apply <database id> --dir <out>/import --table legacy_imports
//                              (add --local for this machine's database)
//   media/…                    the photos: upload.sh puts each in the bucket (pass --local, or nothing for Cloudflare)
// Photos over 1200 px are made smaller with ImageMagick when it's installed, as the admin does when uploading.
import { parseArgs } from 'node:util';
import { readTables } from './dump.ts';
import { buildCatalogue, type Catalogue } from './model.ts';
import { writeCatalogue } from './write.ts';

const { values: args } = parseArgs({
  options: {
    dump: { type: 'string' },
    uploads: { type: 'string' },
    tenant: { type: 'string' },
    out: { type: 'string' },
    bucket: { type: 'string', default: 'hatch-media' },
  },
});
if (!args.dump || !args.tenant) {
  console.error('Usage: node scripts/legacy-import/index.ts --dump <site.sql> --uploads <wp-content/uploads> --tenant <business id> [--out <dir>] [--bucket <name>]');
  process.exit(1);
}
const tenant = args.tenant;
const out = args.out ?? `.cloudflare/legacy-import/${tenant}`;

const tables = await readTables(args.dump, ['posts', 'postmeta', 'terms', 'term_taxonomy', 'term_relationships', 'options']);
const cat: Catalogue = buildCatalogue(tables as never);

const done = writeCatalogue(cat, { tenant, out, bucket: args.bucket, photosFrom: args.uploads, by: 'scripts/legacy-import (#9)' });

console.log(`Imported into ${out}:`);
console.log(`  ${cat.items.length} items (${cat.items.reduce((s, i) => s + i.variations.length, 0)} sizes) in ${cat.categories.length} categories`);
console.log(`  ${cat.lists.length} extra lists, ${cat.lists.reduce((s, l) => s + l.modifiers.length, 0)} extras`);
console.log(`  ${done.menus} menu${done.menus === 1 ? '' : 's'}${cat.locations.length ? ' (one per location)' : ''}`);
console.log(`  ${done.photos} photos, ${(done.bytes / 1024 / 1024).toFixed(1)} MB${done.hasMagick ? '' : ' (ImageMagick not found: copied at full size)'}${done.logo ? ', including the logo' : ''}`);
for (const n of cat.notes) console.log(`  Note: ${n}`);
if (done.missing.length) console.log(`  Note: ${done.missing.length} photos weren't found in the uploads folder.`);
