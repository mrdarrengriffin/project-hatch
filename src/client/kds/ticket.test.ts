import { describe, expect, it } from 'vitest';
import { elapsed, refundText, ticketHtml, waited, type TicketData } from './ticket';

describe('refund on the ticket', () => {
  const t: TicketData = {
    id: 'o1', number: 12, customerName: 'Sam', channel: 'Kiosk', statusName: 'New', statusColour: '#000', alerting: false,
    closed: false, paymentState: 'part_refunded', totalPence: 1000, placedAt: null, lines: [],
  };
  const opts = { showPrices: false, now: 0 };
  it('names the refund state', () => {
    expect(refundText('pending')).toBe('Refund pending');
    expect(refundText('failed')).toBe('Refund failed');
    expect(refundText(null)).toBe('');
    expect(refundText(undefined)).toBe('');
  });
  it('shows it on the status line and as a compact chip', () => {
    expect(ticketHtml({ ...t, refund: 'pending' }, { ...opts, density: 'comfortable' })).toContain('Part refunded £10.00 · <b class="kt-refund kt-refund--pending">Refund pending</b>');
    expect(ticketHtml({ ...t, refund: 'failed' }, { ...opts, density: 'compact' })).toContain('kt-chip--refund-failed">Refund failed</span>');
  });
  it('says nothing when there is no refund problem', () => {
    expect(ticketHtml(t, { ...opts, density: 'comfortable' })).not.toContain('Refund ');
    expect(ticketHtml(t, { ...opts, density: 'compact' })).not.toContain('kt-chip--refund');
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
  it('switches to hours and minutes, then days and hours', () => {
    expect(elapsed(placed, after(3600))).toBe('1h 00m');
    expect(elapsed(placed, after(3600 + 7 * 60 + 42))).toBe('1h 07m');
    expect(elapsed(placed, after(23 * 3600 + 59 * 60))).toBe('23h 59m');
    expect(elapsed(placed, after(2 * 86400 + 3 * 3600))).toBe('2d 03h');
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
