import { describe, expect, it } from 'vitest';
import { elapsed, kitchenExtras, onReadyStrip, refundText, ticketHtml, waited, type TicketData } from './ticket';

const base: TicketData = {
  id: 'o1', number: 12, customerName: 'Sam', channel: 'Kiosk', statusName: 'New', statusColour: '#000', alerting: false,
  closed: false, paymentState: 'paid', totalPence: 1000, placedAt: null, lines: [],
};
const opts = { showPrices: false, now: 0, density: 'comfortable' as const };

describe('refund on the ticket', () => {
  const t: TicketData = { ...base, paymentState: 'part_refunded' };
  it('names the refund state', () => {
    expect(refundText('pending')).toBe('Refund pending');
    expect(refundText('failed')).toBe('Refund failed');
    expect(refundText(null)).toBe('');
    expect(refundText(undefined)).toBe('');
  });
  it('flags it in the header, with the payment in the footer', () => {
    const html = ticketHtml({ ...t, refund: 'pending' }, opts);
    expect(html).toContain('<span class="kt-sep" aria-hidden="true">·</span><b class="kt-refund kt-refund--pending">Refund pending</b>');
    expect(html.slice(html.indexOf('<footer'))).toContain('<span>Part refunded £10.00</span>');
    expect(ticketHtml({ ...t, refund: 'failed' }, { ...opts, density: 'compact' })).toContain('kt-refund--failed">Refund failed</b>');
  });
  it('says nothing when there is no refund problem', () => {
    expect(ticketHtml(t, opts)).not.toContain('Refund ');
  });
});

describe('extras the kitchen way', () => {
  it('leaves defaults off, marks removals, and puts a plus on every other option', () => {
    expect(
      kitchenExtras([
        { list: 'Crust', name: 'Regular', isDefault: true },
        { list: 'Crust', name: 'Thin' },
        { list: 'Add', name: 'Bacon', pricePence: 150 },
        { list: 'Remove', name: 'No onion' },
        { list: 'Drink', name: 'Cola', pricePence: 120 },
      ]),
    ).toEqual([
      { text: '+ Thin', kind: 'add' },
      { text: '+ Bacon', kind: 'add' },
      { text: 'No onion', kind: 'remove' },
      { text: '+ Cola', kind: 'add' },
    ]);
  });
  it('never shows the list question ("Want a drink?:")', () => {
    const t = { ...base, lines: [{ id: 'l1', name: 'Burger', quantity: 1, done: false, modifiers: [{ list: 'Want a drink?', name: 'Cola', pricePence: 120 }] }] };
    const html = ticketHtml(t, opts);
    expect(html).toContain('+ Cola');
    expect(html).not.toContain('Want a drink?');
  });
});

describe('ticket states', () => {
  it('says "Cash taken" for cash, not a second "Collected"', () => {
    const html = ticketHtml({ ...base, paymentState: 'awaiting_cash', totalPence: 1600 }, { ...opts, nextStatus: 'Collected' });
    expect(html).toContain('Cash due <b>£16.00</b>');
    expect(html).toContain('>Cash taken</button>');
  });
  it('pins a standalone card machine order as card due, with Card paid (D49)', () => {
    const html = ticketHtml({ ...base, paymentState: 'awaiting_card', totalPence: 1600 }, { ...opts, nextStatus: 'Collected' });
    expect(html).toContain('Card due <b>£16.00</b>');
    expect(html).toContain('data-collect-card>Card paid</button>');
  });
  it('pins a pay-at-the-window order as due, with Card and Cash (#1)', () => {
    const html = ticketHtml({ ...base, paymentState: 'awaiting_payment', totalPence: 1600 }, opts);
    expect(html).toContain('Due <b>£16.00</b>');
    expect(html).toContain('data-collect-tender="card_elsewhere">Card</button>');
    expect(html).toContain('data-collect-tender="cash">Cash</button>');
  });
  it('puts the item count and payment in the footer, not the header', () => {
    const t = { ...base, paymentState: 'paid', totalPence: 2220, lines: [{ id: 'l1', name: 'Cola', quantity: 2, done: false, modifiers: [] }, { id: 'l2', name: 'Fries', quantity: 1, done: false, modifiers: [] }] };
    const html = ticketHtml(t, opts);
    const [head, foot] = [html.slice(0, html.indexOf('</button>')), html.slice(html.indexOf('<footer'))];
    expect(foot).toContain('<b>3 items</b><span>Total: £22.20</span>');
    expect(head).not.toContain('Total');
  });
  it('shows the total in the footer for cash too, so "Cash due" is only on the strip', () => {
    const html = ticketHtml({ ...base, paymentState: 'awaiting_cash', totalPence: 1600 }, opts);
    expect(html.slice(html.indexOf('<footer'))).toContain('<span>Total: £16.00</span>');
    expect(html.match(/Cash due/g)).toHaveLength(1);
  });
  it('shows the next status with its colour, and no button at the last one', () => {
    expect(ticketHtml(base, { ...opts, nextStatus: 'Ready', nextColour: '#16a34a' })).toContain('<i style="background:#16a34a"></i>Ready</button>');
    expect(ticketHtml(base, { ...opts, nextStatus: null })).not.toContain('data-advance');
  });
  it('is marked late after the late time (shown as "Late")', () => {
    const placed = 1_000_000_000_000;
    expect(ticketHtml({ ...base, placedAt: placed }, { ...opts, now: placed + 4 * 60_000 })).not.toContain('kt--late');
    expect(ticketHtml({ ...base, placedAt: placed }, { ...opts, now: placed + 11 * 60_000 })).toContain('kt--late');
    expect(ticketHtml({ ...base, placedAt: placed, closed: true }, { ...opts, now: placed + 11 * 60_000 })).not.toContain('kt--late');
  });
});

const placed = 1_000_000_000_000;
const after = (s: number) => placed + s * 1000;

describe('ticket timer', () => {
  it('shows minutes and seconds under an hour', () => {
    expect(elapsed(placed, after(0))).toBe('00:00');
    expect(elapsed(placed, after(7 * 60 + 42))).toBe('07:42');
    expect(elapsed(placed, after(59 * 60 + 59))).toBe('59:59');
  });
  it('puts hours in front after an hour, still in digits, and keeps counting past a day', () => {
    expect(elapsed(placed, after(3600))).toBe('01:00:00');
    expect(elapsed(placed, after(3600 + 7 * 60 + 42))).toBe('01:07:42');
    expect(elapsed(placed, after(9 * 3600 + 5))).toBe('09:00:05');
    expect(elapsed(placed, after(23 * 3600 + 59 * 60 + 59))).toBe('23:59:59');
    expect(elapsed(placed, after(2 * 86400 + 3 * 3600))).toBe('51:00:00');
  });
  it('never goes negative and handles no time', () => {
    expect(elapsed(placed, placed - 5000)).toBe('00:00');
    expect(elapsed(null, placed)).toBe('--:--');
  });
  it('says the wait in words', () => {
    expect(waited(placed, after(0))).toBe('Waiting under a second');
    expect(waited(placed, after(1))).toBe('Waiting 1 second');
    expect(waited(placed, after(7 * 60 + 42))).toBe('Waiting 7 minutes 42 seconds');
    expect(waited(placed, after(3600 + 60 + 30))).toBe('Waiting 1 hour 1 minute');
    expect(waited(placed, after(86400 + 2 * 3600))).toBe('Waiting 1 day 2 hours');
  });
});

describe('Ready strip', () => {
  const now = 1_000_000_000_000;
  const ready = { ...base, statusName: 'Ready to collect', statusAt: now - 3 * 60_000 };
  it('takes orders ready for long enough', () => {
    expect(onReadyStrip(ready, 'Ready to collect', now, 2)).toBe(true);
    expect(onReadyStrip(ready, 'Ready to collect', now, 5)).toBe(false);
    expect(onReadyStrip({ ...ready, statusAt: now }, 'Ready to collect', now, 0)).toBe(true);
  });
  it('keeps cash still owed, other statuses and closed orders on the board', () => {
    expect(onReadyStrip({ ...ready, paymentState: 'awaiting_cash' }, 'Ready to collect', now, 2)).toBe(false);
    expect(onReadyStrip({ ...ready, paymentState: 'awaiting_card' }, 'Ready to collect', now, 2)).toBe(false);
    expect(onReadyStrip({ ...ready, paymentState: 'awaiting_payment' }, 'Ready to collect', now, 2)).toBe(false);
    expect(onReadyStrip({ ...ready, statusName: 'Preparing' }, 'Ready to collect', now, 2)).toBe(false);
    expect(onReadyStrip({ ...ready, closed: true }, 'Ready to collect', now, 2)).toBe(false);
    expect(onReadyStrip(ready, null, now, 2)).toBe(false);
  });
});
