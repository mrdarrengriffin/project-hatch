/**
 * The KDS order ticket (the lab review's card, D47; compact is its tighter density). Renders to an HTML string so the live KDS
 * (which redraws from `/api/kds/orders`) and the dev preview page use exactly the same markup. Styles:
 * `src/styles/kds-ticket.css`.
 */

import { slotClock } from '~/modules/slots/label';

export interface TicketModifier {
  /** The modifier list's name ("Add to your burger"), so extras group under it as on the legacy KDS. */
  list: string;
  name: string;
  /** Extra cost, so paid add-ons read "+ Bacon". */
  pricePence?: number;
  /** A default choice when ordered ("Regular" crust): not shown, the kitchen only needs what's different. */
  isDefault?: boolean;
}

export interface TicketLine {
  id: string;
  name: string;
  quantity: number;
  done: boolean;
  modifiers: TicketModifier[];
  pricePence?: number;
}

export interface TicketData {
  id: string;
  number: number | null;
  customerName: string;
  /** Kiosk, Click & Collect, Staff... */
  channel: string;
  statusName: string;
  statusColour: string;
  alerting: boolean;
  closed: boolean;
  paymentState: string;
  totalPence: number;
  /** Epoch ms when the order reached the kitchen. */
  placedAt: number | null;
  /** Epoch ms of its last status change (for how long it has been ready). */
  statusAt?: number | null;
  /** Epoch ms a customer will collect at, when they chose a time (#58), and when it joins the queue. */
  collectAt?: number | null;
  queueAt?: number | null;
  /** A card refund the provider hasn't settled yet, or the latest one failed. */
  refund?: 'pending' | 'failed' | null;
  lines: TicketLine[];
}

export interface TicketOptions {
  density: 'comfortable' | 'compact';
  showPrices: boolean;
  now: number;
  /** Name of the next status, for the advance button; none at the last one. */
  nextStatus?: string | null;
  /** Its colour, shown as a dot on the button: the colour the ticket turns next. */
  nextColour?: string | null;
  /** Minutes after which the timer turns amber, then red. */
  warnAfter?: number;
  lateAfter?: number;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (p: number) => `£${(p / 100).toFixed(2)}`;

const pad = (n: number) => String(n).padStart(2, '0');
const waitedSeconds = (placedAt: number, now: number) => Math.max(0, Math.floor((now - placedAt) / 1000));

/**
 * Time since the order was placed, in digits only: "07:42" (minutes and seconds) under an hour, then hours in front,
 * "01:07:42" (they keep counting past a day, "26:07:42").
 */
export function elapsed(placedAt: number | null, now: number): string {
  if (!placedAt) return '--:--';
  const s = waitedSeconds(placedAt, now);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  return `${h ? `${pad(h)}:` : ''}${pad(m % 60)}:${pad(s % 60)}`;
}

/** The same wait in words, for the timer's tooltip and screen readers: "Waiting 1 hour 7 minutes". */
export function waited(placedAt: number | null, now: number): string {
  if (!placedAt) return 'Not placed yet';
  const s = waitedSeconds(placedAt, now);
  const part = (n: number, unit: string) => (n ? `${n} ${unit}${n === 1 ? '' : 's'}` : '');
  const d = Math.floor(s / 86400);
  const h = Math.floor(s / 3600) % 24;
  const m = Math.floor(s / 60) % 60;
  // Seconds only matter in the first hour.
  const parts = d || h ? [part(d, 'day'), part(h, 'hour'), part(m, 'minute')] : [part(m, 'minute'), part(s % 60, 'second')];
  return `Waiting ${parts.filter(Boolean).join(' ') || 'under a second'}`;
}

export function urgency(placedAt: number | null, now: number, warnAfter = 5, lateAfter = 10): 'ok' | 'warn' | 'late' {
  const m = placedAt ? (now - placedAt) / 60000 : 0;
  return m >= lateAfter ? 'late' : m >= warnAfter ? 'warn' : 'ok';
}

/** The ticket's clock: time waited, or for an order with a collection time, time left until it; late once that's passed. */
export function timer(t: Pick<TicketData, 'placedAt' | 'collectAt'>, now: number, warnAfter?: number, lateAfter?: number): { text: string; title: string; level: 'ok' | 'warn' | 'late' } {
  if (!t.collectAt) return { text: elapsed(t.placedAt, now), title: waited(t.placedAt, now), level: urgency(t.placedAt, now, warnAfter, lateAfter) };
  const title = `Collecting at ${slotClock(t.collectAt)}`;
  const late = Math.floor((now - t.collectAt) / 60_000);
  if (late >= 1) return { text: `${span(late)} late`, title, level: 'late' };
  const left = Math.ceil((t.collectAt - now) / 60_000);
  return { text: left > 0 ? `in ${span(left)}` : 'now', title, level: 'ok' };
}
const span = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)}h ${pad(min % 60)}m`);

/** Modifiers grouped under their list name, in order of first appearance. */
export function groupModifiers(mods: readonly TicketModifier[]): { list: string; names: string[] }[] {
  const groups: { list: string; names: string[] }[] = [];
  for (const m of mods) {
    const g = groups.find((x) => x.list === m.list);
    if (g) g.names.push(m.name);
    else groups.push({ list: m.list, names: [m.name] });
  }
  return groups;
}

/**
 * What the kitchen needs to read about a line's extras: defaults left off, removals ("No onion") marked, everything
 * else as "+ Bacon", so an option never reads like another item.
 */
export function kitchenExtras(mods: readonly TicketModifier[]): { text: string; kind: 'add' | 'remove' }[] {
  return mods.filter((m) => !m.isDefault).map((m) => (/^no\s/i.test(m.name) ? { text: m.name, kind: 'remove' as const } : { text: `+ ${m.name}`, kind: 'add' as const }));
}

/** The footer's money line: the total, unless it was given free or refunded. Cash still owed has its own strip. */
function paymentLabel(t: TicketData): string {
  if (t.paymentState === 'comped') return 'Free';
  if (t.paymentState === 'refunded') return 'Refunded';
  if (t.paymentState === 'payment_cancelled') return 'Payment cancelled';
  if (t.paymentState === 'part_refunded') return `Part refunded ${money(t.totalPence)}`;
  return `Total: ${money(t.totalPence)}`;
}

/** A card refund the provider hasn't settled, or one that failed (D44): empty when there's neither. */
export function refundText(refund: TicketData['refund']): string {
  return refund === 'pending' ? 'Refund pending' : refund === 'failed' ? 'Refund failed' : '';
}

export function ticketHtml(t: TicketData, o: TicketOptions): string {
  const compact = o.density === 'compact';
  // Money still to take at the window: cash, or a standalone card machine (D49). The ticket stays pinned until it's taken.
  const cash = t.paymentState === 'awaiting_cash';
  const card = t.paymentState === 'awaiting_card';
  const window = t.paymentState === 'awaiting_payment'; // pay at the window (#1): staff tap how it was paid
  const clock = timer(t, o.now, o.warnAfter, o.lateAfter);
  const u = clock.level;
  // The header is the status colour; a late order says "Late" beside its number (D47).
  const late = u === 'late' && !t.closed;
  const classes = ['kt', compact ? 'kt--compact' : '', late ? 'kt--late' : '', t.alerting ? 'kt--alert' : '', t.closed ? 'kt--closed' : ''].filter(Boolean).join(' ');

  const lines = t.lines
    .map((l) => {
      const extras = kitchenExtras(l.modifiers);
      const mods = extras.length ? `<span class="kt-mods">${extras.map((e) => `<span class="kt-mod kt-mod--${e.kind}">${esc(e.text)}</span>`).join('')}</span>` : '';
      const price = o.showPrices && l.pricePence ? `<span class="kt-price">${money(l.pricePence)}</span>` : '';
      return `<li class="kt-line${l.done ? ' is-done' : ''}"><button class="kt-tick" data-line="${l.id}" aria-pressed="${l.done}">
        <span class="kt-qty">${l.quantity}×</span><span class="kt-item"><strong>${esc(l.name)}</strong></span>${price}${mods}
      </button></li>`;
    })
    .join('');

  // Top row: number, name and timer. Under it, the order's details: status and how it came in. Payment is in the footer.
  const details = [
    `<span class="kt-status"><i></i>${esc(t.statusName)}</span>`,
    `<span>${esc(t.channel)}${t.collectAt ? ` · <b>collect ${slotClock(t.collectAt)}</b>` : ''}</span>`,
    t.refund ? `<b class="kt-refund kt-refund--${t.refund}">${refundText(t.refund)}</b>` : '',
  ].filter(Boolean);
  // Tapping the header opens the order's menu (status, reprint, cancel, refund...), so it's a button.
  const header = `<button class="kt-head" data-more="${t.id}" aria-haspopup="menu" aria-label="Order ${t.number ?? ''}: more actions">
      <span class="kt-top">
        <span class="kt-title"><strong class="kt-num">${t.number ?? '—'}</strong>${t.customerName ? `<span class="kt-name">${esc(t.customerName)}</span>` : ''}</span>
        <span class="kt-timer kt-timer--${u}${t.collectAt ? ' by' : ''}" data-placed="${t.placedAt ?? ''}" data-collect-at="${t.collectAt ?? ''}" title="${clock.title}">${clock.text}</span>
      </span>
      <span class="kt-meta">${details.join('<span class="kt-sep" aria-hidden="true">·</span>')}</span>
    </button>`;

  const collect = cash
    ? `<div class="kt-cash"><span>Cash due <b>${money(t.totalPence)}</b></span><button data-collect="${t.id}">Cash taken</button></div>`
    : card
      ? `<div class="kt-cash"><span>Card due <b>${money(t.totalPence)}</b></span><button data-collect="${t.id}" data-collect-card>Card paid</button></div>`
      : window
        ? `<div class="kt-cash"><span>Due <b>${money(t.totalPence)}</b></span><button data-collect="${t.id}" data-collect-tender="card_elsewhere">Card</button><button data-collect="${t.id}" data-collect-tender="cash">Cash</button></div>`
        : '';

  // Footer (lab footer round 2, no. 12): item count and payment, a check before bagging, then the next step with
  // the colour the ticket turns next.
  const items = t.lines.reduce((n, l) => n + l.quantity, 0);
  const next = o.nextStatus
    ? `<button class="kt-next" data-advance="${t.id}">${o.nextColour ? `<i style="background:${esc(o.nextColour)}"></i>` : ''}${esc(o.nextStatus)}</button>`
    : '';
  const footer = `<footer class="kt-foot"><p class="kt-sum"><b>${items} item${items === 1 ? '' : 's'}</b><span>${paymentLabel(t)}</span></p>${next}</footer>`;

  return `<article class="${classes}" style="--s:${t.statusColour}" data-order="${t.id}">${header}${collect}<ol class="kt-lines">${lines}</ol>${footer}</article>`;
}

