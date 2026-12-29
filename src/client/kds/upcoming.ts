import { slotClock } from '~/modules/slots/label';
import type { KitchenSlots, KitchenTime } from '~/modules/slots/kitchen';
import { kitchenExtras, type TicketData } from './ticket';

/** A later day with orders booked, and staff's switch for taking more. */
export interface LaterDayData {
  id: string;
  day: string;
  place: string;
  times: KitchenTime[];
  orders: TicketData[];
}
export interface LaterData {
  offered: boolean;
  stopped: boolean;
  days: LaterDayData[];
}

/**
 * Orders booked for later on the kitchen display (#58): the strip of coming times over the tickets, and the Upcoming
 * tab's column for each time. HTML strings, like the tickets. Styles: `src/styles/kds-upcoming.css`.
 */
export const UPCOMING = 'Upcoming';
/** How many times the strip has room for: two hours of quarter hours. */
const STRIP = 8;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** "7 of 8", or "Closed" when staff closed it. */
export const amount = (t: KitchenTime) => (t.limit ? `${t.used} of ${t.limit}` : 'Closed');

function fill(t: KitchenTime): string {
  const k = t.limit ? t.used / t.limit : t.used ? 1 : 0;
  return `<span class="ku-fill${k >= 1 ? ' full' : k > 0.6 ? ' hi' : ''}"><i style="width:${Math.min(100, Math.round(k * 100))}%"></i></span>`;
}

const at = (upcoming: readonly TicketData[], start: number) => upcoming.filter((o) => o.collectAt === start);

export function stripHtml(slots: KitchenSlots, upcoming: readonly TicketData[], now: number): string {
  return slots.times
    .filter((t) => t.start > now)
    .slice(0, STRIP)
    .map((t) => {
      const n = at(upcoming, t.start).length;
      return `<button class="ku-cell${t.limit ? '' : ' shut'}" data-slot="${t.start}" aria-label="${slotClock(t.start)}: ${amount(t)}${n ? `, ${plural(n, 'order')} to come` : ''}">
        <span class="ku-row"><b>${slotClock(t.start)}</b><span>${n ? `${n} to come` : t.limit ? '' : 'Closed'}</span></span>${fill(t)}</button>`;
    })
    .join('');
}

function card(o: TicketData, canMove: boolean, canStart: boolean): string {
  const items = o.lines.reduce((n, l) => n + l.quantity, 0);
  const lines = o.lines
    .map((l) => {
      const extras = kitchenExtras(l.modifiers).map((e) => e.text);
      return `<li>${l.quantity}× ${esc(l.name)}${extras.length ? `<small>${extras.map(esc).join(', ')}</small>` : ''}</li>`;
    })
    .join('');
  return `<article class="ku-card" data-order="${o.id}">
    <button class="ku-head" data-more="${o.id}" aria-haspopup="menu" aria-label="Order ${o.number ?? ''}: more actions"><b>${o.number ?? '—'}</b><span>${esc(o.customerName)}</span><em>${plural(items, 'item')}</em></button>
    <ul>${lines}</ul><p>Start at ${o.queueAt ? slotClock(o.queueAt) : '–'}</p>
    <div class="ku-acts">${canStart ? `<button data-start-early="${o.id}">Start now</button>` : ''}${canMove ? `<button data-move="${o.id}">Move</button>` : ''}</div></article>`;
}

/** What to make for a time, added up over its orders, extras counted under their dish. Most first. */
export function foodFor(orders: readonly TicketData[]): { name: string; quantity: number; extras: { text: string; quantity: number }[] }[] {
  const dishes = new Map<string, { quantity: number; extras: Map<string, number> }>();
  for (const l of orders.flatMap((o) => o.lines)) {
    const d = dishes.get(l.name) ?? { quantity: 0, extras: new Map() };
    d.quantity += l.quantity;
    for (const e of kitchenExtras(l.modifiers)) d.extras.set(e.text, (d.extras.get(e.text) ?? 0) + l.quantity);
    dishes.set(l.name, d);
  }
  return [...dishes].map(([name, d]) => ({ name, quantity: d.quantity, extras: [...d.extras].map(([text, quantity]) => ({ text, quantity })) })).sort((a, b) => b.quantity - a.quantity);
}

const foodHtml = (orders: readonly TicketData[]) =>
  `<ul class="ku-food">${foodFor(orders).map((f) => `<li><b>${f.quantity}×</b><span>${esc(f.name)}${f.extras.map((e) => `<small>${e.quantity} ${esc(e.text)}</small>`).join('')}</span></li>`).join('')}</ul>`;

export type UpcomingList = 'orders' | 'food';

/** `day` is a later day's id; null, or one with nothing left on it, is today. */
export function upcomingHtml(slots: KitchenSlots | null, today: readonly TicketData[], opts: { list: UpcomingList; picked: number | null; now: number; later?: LaterData; day?: string | null }): string {
  const { later } = opts, day = later?.days.find((d) => d.id === opts.day);
  const upcoming = day?.orders ?? today, editable = !day && !!slots?.editable;
  // A later day is only what's booked: its empty times say nothing yet.
  const times = day ? day.times.filter((t) => t.used || at(day.orders, t.start).length) : (slots?.times ?? []).filter((t) => t.start > opts.now);
  const places = new Set(later?.days.map((d) => d.place)).size > 1;
  const dayButton = (id: string, label: string, n: number, on: boolean) => `<button data-day="${esc(id)}" class="${on ? 'on' : ''}" aria-pressed="${on}">${esc(label)}${n ? ` <b>${n}</b>` : ''}</button>`;
  const days = later?.days.length ? `<div class="ku-seg" role="group" aria-label="Day">${dayButton('', 'Today', today.length, !day)}${later.days.map((d) => dayButton(d.id, places && d.place ? `${d.day} · ${d.place}` : d.day, d.orders.length, d === day)).join('')}</div>` : '';
  const stop = later?.offered ? `<button class="ku-stop" data-stop-later="${!later.stopped}">${later.stopped ? 'Take orders for later days' : 'Stop orders for later days'}</button>` : '';
  const pick = (id: UpcomingList, label: string) => `<button data-list-as="${id}" class="${opts.list === id ? 'on' : ''}" aria-pressed="${opts.list === id}">${label}</button>`;
  const column = (t: KitchenTime) => {
    const orders = at(upcoming, t.start);
    const hints = [
      t.cooking ? `${plural(t.cooking, 'order')} cooking now` : '',
      ...t.spread.map((s) => `Also cooking ${s.portions} for ${s.name || `order ${s.number ?? ''}`}, ${slotClock(s.at)}`),
      t.walkUps ? `${t.walkUps} taken by kiosk orders` : '',
    ].filter(Boolean);
    return `<section class="ku-col${opts.picked === t.start ? ' hit' : ''}" data-col="${t.start}" aria-label="${slotClock(t.start)}">
      <header><div><b>${slotClock(t.start)}</b><span>${amount(t)}</span></div>${fill(t)}</header>
      ${opts.list === 'food' ? (orders.length ? foodHtml(orders) : '') : orders.map((o) => card(o, !!day || editable, !day)).join('')}
      ${hints.map((h) => `<p class="ku-hint">${esc(h)}</p>`).join('')}
      ${editable ? `<button class="ku-shut" data-close-time="${t.start}" data-closed="${t.limit > 0}">${t.limit ? 'Close this time' : 'Open again'}</button>` : ''}</section>`;
  };
  return `<div class="ku-top">${days}<div class="ku-seg" role="group" aria-label="Show each time as">${pick('orders', 'Orders')}${pick('food', 'Food to make')}</div>${stop}</div>
    ${times.length ? `<div class="ku-cols${times.length < 4 ? ' few' : ''}" data-cols>${times.map(column).join('')}</div>` : '<p class="kds-none">No more collection times today.</p>'}`;
}

/** The Move menu: its day's other times (its own too when it was booked for another location); one without room asks first. */
export function moveHtml(slots: Pick<KitchenSlots, 'times'> & Partial<Pick<KitchenSlots, 'elsewhere'>>, o: TicketData, full: number | null, now: number): string {
  if (full)
    return `<p class="km-title">${slotClock(full)} is full</p><p class="kp-hint">There isn’t room for order ${o.number ?? ''}. Move it there anyway?</p>
      <button class="kp-item" data-move-to="${full}" data-over>Move anyway</button><button class="kp-item" data-move="${o.id}">Choose another time</button>`;
  const times = slots.times.filter((t) => t.start > now && (t.start !== o.collectAt || slots.elsewhere));
  return `<p class="km-title">Move order ${o.number ?? ''} to</p>${
    times.map((t) => `<button class="kp-item ku-time" data-move-to="${t.start}">${slotClock(t.start)}<span>${amount(t)}</span></button>`).join('') || '<p class="kp-hint">There are no other times that day.</p>'
  }`;
}
