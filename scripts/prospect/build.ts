// Turns a prospect's plan (plan.json, written with .claude/skills/prospect-demo) into a demo business: its SQL, its
// photos, and what removes it again. Nothing is applied here: it's first tried on a throwaway database, with every
// migration, so a mistake in the plan shows up now. The plan and everything written hold a real menu: git-ignored only.
//
//   node scripts/prospect/build.ts <folder> [--bucket hatch-test-media] [--again]
//
// Reads <folder>/plan.json and the photos in <folder>/img. Writes <folder>/demo. --again keeps nothing from last time.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { createServer } from 'vite';
import { fileURLToPath } from 'node:url';
import { writeCatalogue } from '../legacy-import/write.ts';
import { toCatalogue, type Plan } from './plan.ts';

const { values: args, positionals } = parseArgs({ allowPositionals: true, options: { bucket: { type: 'string', default: 'hatch-media' }, again: { type: 'boolean', default: false } } });
const folder = positionals[0];
if (!folder || !existsSync(join(folder, 'plan.json'))) {
  console.error('Usage: node scripts/prospect/build.ts <folder with plan.json> [--bucket <name>] [--again]');
  process.exit(1);
}
const plan = JSON.parse(readFileSync(join(folder, 'plan.json'), 'utf8')) as Plan;
const { catalogue, problems } = toCatalogue(plan);
if (problems.length) {
  console.error(`The plan has ${problems.length} problem${problems.length === 1 ? '' : 's'}:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
const out = join(folder, 'demo');
if (existsSync(out)) {
  if (!args.again) {
    console.error(`${out} is already there. If that demo was put anywhere, remove it first (its remove.sql), then use --again.`);
    process.exit(1);
  }
  rmSync(out, { recursive: true });
}
mkdirSync(out, { recursive: true });

// The app's own code makes the business, so a demo starts exactly as a new business does.
const root = fileURLToPath(new URL('../../', import.meta.url));
const vite = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  cacheDir: join(root, '.cloudflare/prospect-vite'),
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, watch: null, hmr: false, ws: false },
  resolve: {
    alias: [
      { find: /^~\//, replacement: join(root, 'src/') },
      { find: /^cloudflare:workers$/, replacement: join(root, 'src/test/cloudflare-workers.ts') },
    ],
  },
});
try {
  const { startDemo } = (await vite.ssrLoadModule('/scripts/prospect/business.ts')) as typeof import('./business.ts');
  const demo = await startDemo(plan);
  try {
    const done = writeCatalogue(catalogue, { tenant: demo.tenantId, out, bucket: args.bucket, photosFrom: join(folder, 'img'), by: 'scripts/prospect', before: demo.sql });
    writeFileSync(join(out, 'remove.sql'), demo.removal.join('\n') + '\n');
    await demo.check(readFileSync(join(out, 'import', '0001_catalogue.sql'), 'utf8'), readFileSync(join(out, 'remove.sql'), 'utf8'), catalogue.items.length);
    writeFileSync(join(out, 'demo.json'), JSON.stringify({ tenantId: demo.tenantId, slug: plan.slug, made: new Date().toISOString().slice(0, 10), deleteBy: new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10) }, null, 2));
    console.log(`Built and checked ${out}: ${catalogue.items.length} dishes, ${catalogue.lists.length} lists of extras, ${done.photos} photos${done.logo ? ' with the logo' : ''}.`);
    if (done.missing.length) console.log(`  Photos not found in img/: ${done.missing.join(', ')}`);
    for (const n of catalogue.notes) console.log(`  Note: ${n}`);
  } finally {
    await demo.stop();
  }
} finally {
  await vite.close();
}
