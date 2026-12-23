import type { Ctx } from '~/server/context';
import { allows, type Need } from '~/modules/staff/permissions';
import { features } from '~/modules/features/service';
import type { FeatureId } from '~/modules/features/catalogue';
import { listItems, listModifierLists, listSoldOut } from '~/modules/catalogue/service';
import { formatPence } from '~/modules/catalogue/pricing/price-basket';
import { findOrdersByNumber } from '~/modules/orders/service';
import { listBrands } from '~/modules/tenancy/service';
import { partsWith, sectionsFor, sectionsWith } from '~/modules/settings/sections';
import { fieldsOf } from '~/modules/settings/form';
import { imageUrl } from '~/server/media/images';
import { best, DOS, orderNumber, type SearchResult, type SettingEntry } from './rules';

/** Admin pages, as in the sidebar, with other words people use for them. */
const PAGES: { title: string; href: string; sub: string; words: string; need?: Need; feature?: FeatureId }[] = [
  { title: 'Today', href: '/admin', sub: 'Takings so far, and open, pause or close', words: 'home dashboard takings sales open close pause' },
  { title: 'Orders', href: '/admin/orders', sub: 'Every order, by day', words: 'orders history refunds receipts', need: 'orders' },
  { title: 'Upcoming', href: '/admin/upcoming', sub: 'Orders booked for later, and today’s collection times', words: 'upcoming booked later collection times slots move start early close', need: 'orders', feature: 'slots' },
  { title: 'Items', href: '/admin/items', sub: 'Your menu’s dishes, prices and photos', words: 'menu dishes food products prices photos', need: 'menu' },
  { title: 'Extras', href: '/admin/modifiers', sub: 'Choices customers add: sauces, toppings, sizes', words: 'extras modifiers options add ons toppings sauces', need: 'menu' },
  { title: 'Menus', href: '/admin/menus', sub: 'Which items are on sale, and when', words: 'menus categories sections', need: 'menu' },
  { title: 'Translations', href: '/admin/translations', sub: 'The menu in other languages', words: 'translations languages polish spanish french', need: 'menu', feature: 'languages' },
  { title: 'Sold out', href: '/admin/sold-out', sub: 'Switch items and extras off for today', words: 'sold out unavailable off', need: 'stock' },
  { title: 'Stock', href: '/admin/stock', sub: 'Ingredients, recipes and counts', words: 'stock ingredients inventory recipes counts', need: 'stock', feature: 'stock' },
  { title: 'Reports', href: '/admin/reports', sub: 'Sales, best sellers, busy times', words: 'reports sales takings best sellers tips vat', need: 'reports' },
  { title: 'Devices', href: '/admin/devices', sub: 'Kiosks, kitchen displays, card machines and printers', words: 'devices kiosk kds kitchen display card machine reader printer pair', need: 'devices' },
  { title: 'Notifications', href: '/admin/notifications', sub: 'What went wrong with devices, and when', words: 'notifications alerts log history device offline paper battery', need: 'devices' },
  { title: 'Billing', href: '/admin/billing', sub: 'Your plan and invoices', words: 'billing invoices plan subscription', need: 'owner' },
];

const STATES: Record<string, { text: string; tone: 'ok' | 'warn' | 'bad' }> = {
  awaiting_cash: { text: 'Cash due', tone: 'warn' },
  awaiting_card: { text: 'Card due', tone: 'warn' },
  awaiting_payment: { text: 'Due', tone: 'warn' },
  paid: { text: 'Paid', tone: 'ok' },
  part_refunded: { text: 'Part refunded', tone: 'warn' },
  refunded: { text: 'Refunded', tone: 'bad' },
  payment_cancelled: { text: 'Payment cancelled', tone: 'bad' },
  voided: { text: 'Cancelled', tone: 'bad' },
  comped: { text: 'Free', tone: 'ok' },
};

const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Every setting this person can open, by section and by field (label and help). */
function settingEntries(user: Ctx['user'], has: Set<FeatureId>): SettingEntry[] {
  if (!user) return [];
  const out: SettingEntry[] = [];
  for (const s of sectionsWith(sectionsFor(user), has)) {
    const href = `/admin/settings/${s.id}`;
    out.push({ title: s.label, sub: `Settings · ${s.description}`, href, words: s.description });
    for (const p of partsWith(s.parts, has)) {
      for (const f of fieldsOf(p.group, p.keys)) {
        out.push({ title: f.label, sub: `Settings › ${s.label}${p.heading && p.heading !== s.label ? ` › ${p.heading}` : ''}`, href: `${href}#s-${p.group.id}-${f.key}`, words: `${f.help ?? ''} ${s.label} ${p.heading ?? ''}` });
      }
    }
  }
  return out;
}

/** Admin search (#36): what this person can open that matches `query`, grouped as GROUPS orders them. */
export async function search(ctx: Ctx, query: string): Promise<SearchResult[]> {
  const q = query.trim().slice(0, 80);
  if (!q) return [];
  const user = ctx.user;
  const may = (need?: Need | null) => !need || allows(user, need);
  const has = await features(ctx);
  const out: SearchResult[] = [];

  // A number is an order number: settings and pages only get in the way.
  const n = orderNumber(q);
  const words = n === null;
  if (words) out.push(...best(q, DOS.filter((d) => may(d.need)), (d) => [d.title, d.words], 3).map((d): SearchResult => ({ kind: 'do', title: d.title, sub: d.sub, href: d.href })));

  if (may('menu') || may('stock')) {
    const [items, lists, brands] = await Promise.all([listItems(ctx), may('menu') ? listModifierLists(ctx) : Promise.resolve([]), listBrands(ctx)]);
    // Sold out from the results only when there's one brand: with more, which brand's is a question (#37).
    const brand = brands.length === 1 ? brands[0]! : null;
    const off = brand && may('stock') ? new Set((await listSoldOut(ctx, brand.id)).filter((s) => s.target === 'item').map((s) => s.targetId)) : null;
    for (const i of best(q, items, (i) => [i.name, i.variations.map((v) => v.name).join(' ')], 5)) {
      const prices = i.variations.map((v) => (i.variations.length > 1 && v.name ? `${v.name} ${formatPence(v.pricePence)}` : formatPence(v.pricePence))).join(', ');
      out.push({
        kind: 'item',
        title: i.name,
        sub: prices,
        href: may('menu') ? `/admin/items/${i.id}` : '/admin/sold-out',
        photo: imageUrl(i.imageKey),
        soldOut: brand && off ? { itemId: i.id, brandId: brand.id, on: !off.has(i.id) } : undefined,
      });
    }
    for (const l of best(q, lists, (l) => [l.name, l.modifiers.map((m) => m.name).join(' ')], 4)) {
      const names = l.modifiers.map((m) => m.name);
      out.push({ kind: 'extra', title: l.name, sub: `${names.slice(0, 4).join(', ')}${names.length > 4 ? '…' : ''}${l.itemCount ? ` · on ${l.itemCount} item${l.itemCount === 1 ? '' : 's'}` : ''}`, href: `/admin/modifiers/${l.id}` });
    }
  }

  if (n !== null && may('orders')) {
    for (const { order } of await findOrdersByNumber(ctx, n)) {
      const st = STATES[order.paymentState];
      out.push({ kind: 'order', title: `Order #${order.number}`, sub: `${day.format(order.createdAt)} · ${formatPence(order.totalPence)}`, href: `/admin/orders/${order.id}`, pill: st });
    }
  }

  if (!words) return out;
  out.push(...best(q, settingEntries(user, has), (s) => [s.title, s.words], 5).map((s): SearchResult => ({ kind: 'setting', title: s.title, sub: s.sub, href: s.href })));

  const pages = PAGES.filter((p) => may(p.need) && (!p.feature || has.has(p.feature)));
  out.push(...best(q, pages, (p) => [p.title, p.words], 3).map((p): SearchResult => ({ kind: 'page', title: p.title, sub: p.sub, href: p.href })));
  return out;
}
