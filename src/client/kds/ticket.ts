/**
 * The KDS order ticket (design A2, with A3 as its compact density). Renders to an HTML string so the live KDS
 * (which redraws from `/api/kds/orders`) and the dev preview page use exactly the same markup. Styles:
 * `src/styles/kds-ticket.css`.
 */

export interface TicketModifier {
  /** The modifier list's name ("Add to your burger"), so extras group under it as on the legacy KDS. */
  list: string;
  name: string;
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
  /** HH:MM a customer will collect at, when they chose a time. */
  collectAt?: string | null;
  /** A card refund Square hasn't settled yet, or the latest one failed. */
  refund?: 'pending' | 'failed' | null;
  lines: TicketLine[];
}

export interface TicketOptions {
  density: 'comfortable' | 'compact';
  showPrices: boolean;
  now: number;
  /** Name of the next status, for the advance button; none at the last one. */
  nextStatus?: string | null;
  /** Minutes after which the timer turns amber, then red. */
  warnAfter?: number;
  lateAfter?: number;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const money = (p: number) => `£${(p / 100).toFixed(2)}`;
const clock = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });

const pad = (n: number) => String(n).padStart(2, '0');
const waitedSeconds = (placedAt: number, now: number) => Math.max(0, Math.floor((now - placedAt) / 1000));

/**
 * Time since the order was placed, short enough for the ticket: "07:42" (minutes and seconds) under an hour, then
 * "1h 07m" (seconds stop mattering), then "2d 03h".
 */
export function elapsed(placedAt: number | null, now: number): string {
  if (!placedAt) return '--:--';
  const s = waitedSeconds(placedAt, now);
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  if (h >= 24) return `${Math.floor(h / 24)}d ${pad(h % 24)}h`;
  if (h >= 1) return `${h}h ${pad(m % 60)}m`;
  return `${pad(m)}:${pad(s % 60)}`;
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

function paymentLabel(t: TicketData): string {
  if (t.paymentState === 'awaiting_cash') return `Cash due ${money(t.totalPence)}`;
  if (t.paymentState === 'comped') return 'Free';
  if (t.paymentState === 'refunded') return 'Refunded';
  if (t.paymentState === 'part_refunded') return `Part refunded ${money(t.totalPence)}`;
  return `Paid ${money(t.totalPence)}`;
}

/** A card refund Square hasn't settled, or one that failed (D44): empty when there's neither. */
export function refundText(refund: TicketData['refund']): string {
  return refund === 'pending' ? 'Refund pending' : refund === 'failed' ? 'Refund failed' : '';
}

/** The refund flag as a chip (compact tickets) or a mark on the status line (comfortable). */
function refundMark(t: TicketData, chip: boolean): string {
  if (!t.refund) return '';
  return chip
    ? `<span class="kt-chip kt-chip--refund kt-chip--refund-${t.refund}">${refundText(t.refund)}</span>`
    : ` · <b class="kt-refund kt-refund--${t.refund}">${refundText(t.refund)}</b>`;
}

export function ticketHtml(t: TicketData, o: TicketOptions): string {
  const compact = o.density === 'compact';
  const cash = t.paymentState === 'awaiting_cash';
  const head = cash ? 'var(--amber)' : t.statusColour;
  const u = urgency(t.placedAt, o.now, o.warnAfter, o.lateAfter);
  const classes = ['kt', compact ? 'kt--compact' : '', t.alerting ? 'kt--alert' : '', t.closed ? 'kt--closed' : ''].filter(Boolean).join(' ');
  const who = `${t.number ?? '—'}${t.customerName ? ` – ${esc(t.customerName)}` : ''}`;

  const lines = t.lines
    .map((l) => {
      const groups = groupModifiers(l.modifiers);
      const extras = compact
        ? groups.length
          ? `<p class="kt-mods">${groups.map((g) => esc(g.names.join(', '))).join(' · ')}</p>`
          : ''
        : groups.map((g) => `<p class="kt-mods"><span class="kt-list">${esc(g.list)}:</span> ${esc(g.names.join(', '))}</p>`).join('');
      const price = o.showPrices && l.pricePence ? `<span class="kt-price">${money(l.pricePence)}</span>` : '';
      return `<li class="kt-line${l.done ? ' is-done' : ''}"><button class="kt-tick" data-line="${l.id}" aria-pressed="${l.done}">
        <span class="kt-qty">${l.quantity}${compact ? '' : ' x'}</span><span class="kt-item"><strong>${esc(l.name)}</strong>${extras}</span>${price}
      </button></li>`;
    })
    .join('');

  const header = compact
    ? `<header class="kt-head">
        <strong class="kt-num">${t.number ?? '—'}</strong><span class="kt-name">${esc(t.customerName)}</span>
        <span class="kt-timer kt-timer--${u}" data-placed="${t.placedAt ?? ''}" title="${waited(t.placedAt, o.now)}">${elapsed(t.placedAt, o.now)}</span>
      </header>
      <p class="kt-chips"><span class="kt-chip" style="--s:${t.statusColour}">${esc(t.statusName)}</span>${
        cash ? `<span class="kt-chip kt-chip--cash">${paymentLabel(t)}</span>` : t.paymentState === 'comped' ? '<span class="kt-chip kt-chip--comp">Free</span>' : ''
      }${refundMark(t, true)}<span class="kt-channel">${esc(t.channel)}${t.collectAt ? ` · ${esc(t.collectAt)}` : ''}</span></p>`
    : `<header class="kt-head">
        <div class="kt-who"><strong>${who}</strong><small>${esc(t.statusName)} · ${paymentLabel(t)}${refundMark(t, false)}</small></div>
        <div class="kt-clock"><span class="kt-timer kt-timer--${u}" data-placed="${t.placedAt ?? ''}" title="${waited(t.placedAt, o.now)}">${elapsed(t.placedAt, o.now)}</span><small>${t.placedAt ? clock(t.placedAt) : ''}</small></div>
      </header>`;

  const collect = cash
    ? `<div class="kt-cash"><span>Collect <b>${money(t.totalPence)}</b> cash</span><button data-collect="${t.id}">Collected</button></div>`
    : '';

  const footer = `<footer class="kt-foot">
      ${compact ? '' : `<span class="kt-channel">${esc(t.channel)}${t.collectAt ? ` · collect ${esc(t.collectAt)}` : ''}</span>`}
      ${o.nextStatus ? `<button class="kt-next" data-advance="${t.id}">${esc(o.nextStatus)} →</button>` : ''}
      <button class="kt-more" data-more="${t.id}" aria-label="More actions">•••</button>
    </footer>`;

  return `<article class="${classes}" style="--s:${head}" data-order="${t.id}">${header}${collect}<ol class="kt-lines">${lines}</ol>${footer}</article>`;
}
