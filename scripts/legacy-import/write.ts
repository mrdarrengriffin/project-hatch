// Writes a catalogue (model.ts) as SQL for an existing Hatch business, with its photos and an upload script. Used by the
// legacy importer (#9) and by prospect demos (scripts/prospect). The output holds a real menu: git-ignored folders only.
import { copyFileSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, extname } from 'node:path';
import type { Catalogue } from './model.ts';

export interface WriteOptions {
  tenant: string;
  out: string;
  bucket: string;
  /** The folder the catalogue's photo names are in. */
  photosFrom?: string;
  /** Said at the top of the SQL. */
  by: string;
  /** Statements to run first (a prospect demo makes its business here). */
  before?: string[];
}

export function writeCatalogue(cat: Catalogue, { tenant, out, bucket, photosFrom, by, before = [] }: WriteOptions) {
  // ---------- Photos ----------
  const hasMagick = (() => {
    try {
      execFileSync('convert', ['-version'], { stdio: 'ignore' });
      return true;
    } catch {
      return false;
    }
  })();
  const TYPES: Record<string, string> = { '.jpg': 'jpg', '.jpeg': 'jpg', '.png': 'png', '.webp': 'webp' };
  const photos = new Map<string, string>(); // legacy file → Hatch key
  const missing: string[] = [];
  mkdirSync(join(out, 'media', tenant), { recursive: true });
  /** Copies a legacy upload into the output as `<tenant>/<uuid>.<ext>` and returns its key, or null without one. */
  function photo(file: string | null): string | null {
    if (!file) return null;
    if (photos.has(file)) return photos.get(file)!;
    const type = TYPES[extname(file).toLowerCase()];
    const src = photosFrom ? join(photosFrom, file) : null;
    if (!type || !src || !existsSync(src)) {
      missing.push(file);
      return null;
    }
    const key = `${tenant}/${crypto.randomUUID()}.${type}`;
    const dest = join(out, 'media', key);
    if (hasMagick) execFileSync('convert', [src, '-auto-orient', '-resize', '1200x1200>', '-strip', ...(type === 'jpg' ? ['-quality', '85'] : []), dest]);
    else copyFileSync(src, dest);
    photos.set(file, key);
    return key;
  }

  // ---------- SQL ----------
  const q = (v: string | number | null | undefined) => (v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${v.replace(/'/g, "''")}'`);
  const T = q(tenant);
  const uid = () => crypto.randomUUID();
  const sql: string[] = [`-- Written by ${by}. Catalogue only: no orders, customers or staff.`];
  const brand = `(SELECT id FROM brands WHERE tenant_id = ${T} ORDER BY sort LIMIT 1)`;

  const logo = photo(cat.logo);
  const now = Date.now();
  /** Merges values into one of the business's settings groups (account-wide), keeping any already set. */
  const setting = (group: string, values: Record<string, unknown>) => {
    const sets = Object.entries(values).map(([k, v]) => `'$.${k}', json(${q(JSON.stringify(v))})`).join(', ');
    sql.push(
      `INSERT INTO settings (tenant_id, scope, scope_id, "group", "values", updated_at) VALUES (${T}, 'account', ${T}, ${q(group)}, ${q(JSON.stringify(values))}, ${now}) ON CONFLICT DO UPDATE SET "values" = json_set("values", ${sets}), updated_at = ${now};`,
    );
  };
  // The logo: on receipts (the brand's) and on the kiosk's welcome screen.
  if (logo) {
    sql.push(`UPDATE brands SET logo_key = ${q(logo)} WHERE tenant_id = ${T} AND id = ${brand};`);
    setting('kiosk', { splashLogo: 'custom', splashLogoKey: logo, ...(cat.showLocation ? { showLocation: true } : {}) });
  } else if (cat.showLocation) setting('kiosk', { showLocation: true });

  const catId = new Map(cat.categories.map((c) => [c, uid()]));
  cat.categories.forEach((c, k) => sql.push(`INSERT INTO categories (id, tenant_id, name, sort) VALUES (${q(catId.get(c)!)}, ${T}, ${q(c)}, ${k + 1});`));

  // Extra lists and their extras.
  const listId = new Map<string, string>();
  const modId = new Map<string, string>(); // `${list key}|${extra id}` → modifier id
  for (const l of cat.lists) {
    const id = uid();
    listId.set(l.key, id);
    const pictured = l.modifiers.some((x) => x.photo || x.icon);
    sql.push(
      `INSERT INTO modifier_lists (id, tenant_id, name, description, min_select, max_select, display) VALUES (${q(id)}, ${T}, ${q(l.name)}, ${q(l.description)}, ${l.required ? 1 : 0}, ${l.single ? 1 : Math.max(1, l.modifiers.length)}, ${q(pictured ? 'images' : 'chips')});`,
    );
    l.modifiers.forEach((x, k) => {
      const mid = uid();
      modId.set(`${l.key}|${x.extraId}`, mid);
      sql.push(
        `INSERT INTO modifiers (id, tenant_id, list_id, name, image_key, icon, price_pence, is_default, diet, sort) VALUES (${q(mid)}, ${T}, ${q(id)}, ${q(x.name)}, ${q(photo(x.photo))}, ${q(x.icon)}, ${x.pricePence}, ${x.isDefault ? 1 : 0}, 'unset', ${k + 1});`,
      );
    });
  }

  // Items, sizes, their lists and per-item prices.
  const itemId = new Map<(typeof cat.items)[number], string>();
  for (const i of cat.items) {
    const id = uid();
    itemId.set(i, id);
    sql.push(
      `INSERT INTO items (id, tenant_id, category_id, name, description, image_key, allergens, tags, badge, quick_add, sort) VALUES (${q(id)}, ${T}, ${q(catId.get(i.category)!)}, ${q(i.name)}, ${q(i.description)}, ${q(photo(i.photo))}, ${q(JSON.stringify(i.allergens))}, ${q(JSON.stringify(i.tags ?? []))}, ${q(i.badge)}, ${i.quickAdd ? 1 : 0}, ${i.sort});`,
    );
    i.variations.forEach((v, k) =>
      sql.push(`INSERT INTO variations (id, tenant_id, item_id, name, price_pence, cost_pence, sort) VALUES (${q(uid())}, ${T}, ${q(id)}, ${q(v.name)}, ${v.pricePence}, ${q(v.costPence)}, ${k + 1});`),
    );
    i.lists.forEach((use, k) => {
      sql.push(`INSERT INTO item_modifier_lists (tenant_id, item_id, list_id, sort) VALUES (${T}, ${q(id)}, ${q(listId.get(use.key)!)}, ${k + 1});`);
      for (const [extraId, o] of use.overrides)
        sql.push(
          `INSERT INTO item_modifier_overrides (tenant_id, item_id, modifier_id, price_pence, is_default, hidden) VALUES (${T}, ${q(id)}, ${q(modId.get(`${use.key}|${extraId}`)!)}, ${q(o.pricePence)}, ${o.isDefault === undefined ? 'NULL' : o.isDefault ? 1 : 0}, ${o.hidden ? 1 : 0});`,
        );
    });
  }

  // Menus: one per legacy location (or one for everything), sections by category in the legacy order. The legacy
  // site's current location gets the business's first location and the default menu.
  const places = cat.locations.length ? cat.locations : [{ id: '', name: 'Menu' }];
  const current = places.find((p) => p.id === cat.currentLocation) ?? places[0]!;
  const ordered = [current, ...places.filter((p) => p !== current)];
  ordered.forEach((place, k) => {
    const menu = uid();
    sql.push(`INSERT INTO menus (id, tenant_id, brand_id, name, is_default) VALUES (${q(menu)}, ${T}, ${brand}, ${q(place.name)}, ${k === 0 ? 1 : 0});`);
    const onMenu = cat.items.filter((i) => !place.id || !i.locations.length || i.locations.includes(place.id));
    const sections = [...new Set(onMenu.map((i) => i.category))];
    sections.forEach((name, s) => {
      const section = uid();
      sql.push(`INSERT INTO menu_sections (id, tenant_id, menu_id, name, sort) VALUES (${q(section)}, ${T}, ${q(menu)}, ${q(name)}, ${s + 1});`);
      onMenu.filter((i) => i.category === name).forEach((i, n) => sql.push(`INSERT INTO menu_items (tenant_id, section_id, item_id, sort) VALUES (${T}, ${q(section)}, ${q(itemId.get(i)!)}, ${n + 1});`));
    });
    if (!place.id) return;
    // Locations: the business's first one (made by the Console) takes the current location's name; others are added.
    const loc = k === 0 ? `(SELECT id FROM locations WHERE tenant_id = ${T} ORDER BY sort LIMIT 1)` : q(uid());
    if (k === 0) sql.push(`UPDATE locations SET name = ${q(place.name)} WHERE tenant_id = ${T} AND id = ${loc};`);
    else sql.push(`INSERT INTO locations (id, tenant_id, name, sort) VALUES (${loc}, ${T}, ${q(place.name)}, ${k + 1});`);
    sql.push(
      `INSERT INTO settings (tenant_id, scope, scope_id, "group", "values", updated_at) VALUES (${T}, 'location', ${loc}, 'ordering', ${q(JSON.stringify({ menuId: menu }))}, ${now}) ON CONFLICT DO UPDATE SET "values" = json_set("values", '$.menuId', ${q(menu)}), updated_at = ${now};`,
    );
  });

  mkdirSync(join(out, 'import'), { recursive: true });
  writeFileSync(join(out, 'import', '0001_catalogue.sql'), [...before, ...sql].join('\n') + '\n');

  // Uploading the photos: one command per file, for this machine (--local) or Cloudflare.
  const types: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
  const upload = [
    '#!/bin/sh',
    '# Puts the imported photos in the bucket. ./upload.sh --local for this machine; ./upload.sh for Cloudflare.',
    'HERE=$(cd "$(dirname "$0")" && pwd)',
    'cd "$(git -C "$HERE" rev-parse --show-toplevel)" || exit 1',
    ...[...photos.values()].map((key) => `npx cf r2 objects put ${key} --bucket-name ${bucket} --file "$HERE/media/${key}" --content-type ${types[key.split('.').pop()!]} "$@" > /dev/null || exit 1`),
    `echo "${photos.size} photos uploaded."`,
  ];
  writeFileSync(join(out, 'upload.sh'), upload.join('\n') + '\n', { mode: 0o755 });
  const bytes = [...photos.values()].reduce((s, key) => s + statSync(join(out, 'media', key)).size, 0);
  return { menus: ordered.length, photos: photos.size, bytes, missing, hasMagick, logo };
}
