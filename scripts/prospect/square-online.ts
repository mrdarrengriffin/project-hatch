// Reads a Square Online shop's public menu, the same feed its own order page loads for every visitor (prospect demos;
// .claude/skills/prospect-demo). A handful of requests, spaced out. What it saves is a real menu: git-ignored folders only.
//
//   node scripts/prospect/square-online.ts <order page address> <folder>
//
// Writes <folder>/raw/*.json (as sent) and <folder>/found.json (dishes, choices, prices, photos, in one simple shape).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [address, folder] = process.argv.slice(2);
if (!address || !folder) {
  console.error('Usage: node scripts/prospect/square-online.ts <order page address> <folder>');
  process.exit(1);
}
const UA = 'Mozilla/5.0 (compatible; menu-reader)';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
mkdirSync(join(folder, 'raw'), { recursive: true });

async function get(url: string, name: string): Promise<string> {
  const res = await fetch(url, { headers: { 'user-agent': UA } });
  if (!res.ok) throw new Error(`${res.status} from ${url}. If the site is refusing, stop and work from a PDF or photos of the menu.`);
  const text = await res.text();
  writeFileSync(join(folder!, 'raw', name), text);
  await wait(2000);
  return text;
}

/** The JSON object assigned to `window.<name>` in a page. */
function assigned(html: string, name: string): Record<string, any> {
  const at = html.indexOf(`window.${name}`);
  if (at < 0) throw new Error(`This doesn't look like a Square Online shop (no ${name}).`);
  const s = html.slice(html.indexOf('{', at));
  let depth = 0, quoted = false, escaped = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (escaped) escaped = false;
    else if (c === '\\') escaped = true;
    else if (c === '"') quoted = !quoted;
    else if (!quoted && c === '{') depth++;
    else if (!quoted && c === '}' && !--depth) return JSON.parse(s.slice(0, i + 1));
  }
  throw new Error('The page ended early.');
}

const rows = (v: any): any[] => v?.data ?? (Array.isArray(v) ? v : []);
const plain = (html: string | null) => (html ?? '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&rsquo;/g, '’').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const pence = (pounds: unknown) => Math.round(Number(pounds ?? 0) * 100);

const site = assigned(await get(address, 'order.html'), '__BOOTSTRAP_STATE__').siteData;
const look = site.snapshot.properties;
const api = `https://cdn5.editmysite.com/app/store/api/v28/editor/users/${site.user.id}/sites/${site.site.properties.classicSiteID}`;
const places = rows(JSON.parse(await get(`${api}/store-locations?page=1&per_page=50&include=address`, 'locations.json')));
const include = 'images,media_files,options,skus,modifiers,categories';
const products: any[] = [];
for (let page = 1; page <= 10; page++) {
  const got = rows(JSON.parse(await get(`${api}/products?page=${page}&per_page=100&include=${include}`, `products-${page}.json`)));
  products.push(...got);
  if (got.length < 100) break;
}

// What each pickup place has on its order page. The rest are usually the till's own buttons, or old dishes.
const onSale = new Set<string>();
for (const p of places.filter((p) => p.pickup_enabled).slice(0, 5))
  for (const d of rows(JSON.parse(await get(`${api}/store-locations/${p.square_id ?? p.id}/products?page=1&per_page=200&has_categories=1&fulfillments[]=pickup`, `on-sale-${p.id}.json`)))) onSale.add(d.id);

const origin = new URL(address).origin;
const found = {
  system: 'Square Online',
  name: look.title,
  colour: look.color?.primaryColor ?? null,
  logo: look.logo ? origin + look.logo : null,
  /** Square's own list of what this site's plan includes; a custom domain needs a paid plan. */
  planHints: { customDomain: !new URL(address).hostname.endsWith('.square.site'), features: site.siteFeatures },
  places: places.map((p) => ({ name: p.display_name ?? p.nickname, pickup: p.pickup_enabled, delivery: p.delivery_enabled, tables: p.dine_in_enabled })),
  dishes: products.map((p) => ({
    name: p.name,
    description: plain(p.short_description),
    sections: rows(p.categories).map((c) => c.name),
    onOrderPage: onSale.has(p.id),
    visible: p.visibility,
    popularity: p.popularity_score,
    versions: rows(p.skus).map((s) => ({ name: s.name, pence: pence(s.price?.current ?? s.price?.regular ?? p.price?.low) })),
    choices: rows(p.modifiers).map((m) => ({ name: m.name, min: m.min_selected, max: m.max_selected, options: rows(m.choices).map((c) => ({ name: c.name, pence: pence(c.price) })) })),
    photos: rows(p.images).map((i) => i.absolute_url ?? i.url),
  })),
};
writeFileSync(join(folder, 'found.json'), JSON.stringify(found, null, 2));
const lists = new Set(found.dishes.flatMap((d) => d.choices.map((c) => JSON.stringify(c))));
console.log(`${found.name}: ${found.dishes.length} dishes (${onSale.size} on the order page), ${lists.size} different lists of extras, ${found.dishes.filter((d) => d.photos.length).length} dishes with a photo. Saved ${join(folder, 'found.json')}.`);
