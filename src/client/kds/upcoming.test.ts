import { describe, expect, it } from 'vitest';
import type { KitchenSlots } from '~/modules/slots/kitchen';
import type { TicketData } from './ticket';
import { foodFor, moveHtml, stripHtml, upcomingHtml } from './upcoming';

const at = (h: number, m: number) => Date.UTC(2026, 11, 23, h, m);
const order = (over: Partial<TicketData>): TicketData => ({
  id: 'o1', number: 48, customerName: 'Nadia', channel: 'Click & Collect', statusName: 'New', statusColour: '#000', alerting: false, closed: false,
  paymentState: 'awaiting_payment', totalPence: 2350, placedAt: at(17, 0), collectAt: at(18, 15), queueAt: at(18, 0),
  lines: [{ id: 'l', name: 'Classic Burger', quantity: 2, done: false, modifiers: [{ list: 'Remove', name: 'No onion' }] }], ...over,
});
const time = (h: number, m: number, over = {}) => ({ start: at(h, m), used: 0, limit: 8, cooking: 0, spread: [], walkUps: 0, ...over });
const slots: KitchenSlots = {
  lengthMinutes: 15, editable: true, elsewhere: null, unopened: null,
  times: [time(18, 0, { limit: 0 }), time(18, 15, { used: 6, cooking: 1 }), time(18, 30, { used: 8, spread: [{ number: 51, name: 'Football <club>', portions: 4, at: at(19, 0) }] })],
};
const now = at(17, 50);

describe('orders booked for later on the kitchen display', () => {
  it('shows each coming time in the strip: orders to come, closed, and how full', () => {
    const html = stripHtml(slots, [order({})], now);
    expect(html.match(/data-slot/g)).toHaveLength(3);
    expect(html).toContain('1 to come');
    expect(html).toContain('ku-cell shut');
    expect(html).toContain('ku-fill hi');
    expect(html).toContain('ku-fill full');
    expect(stripHtml(slots, [], at(18, 15)).match(/data-slot/g)).toHaveLength(1);
  });

  it('gives each time a column with its orders, what else it cooks, and names made safe', () => {
    const html = upcomingHtml(slots, [order({ customerName: '<b>' })], { list: 'orders', picked: at(18, 15), now });
    expect(html).toContain('2× Classic Burger<small>No onion</small>');
    expect(html).toContain('Start at 18:00');
    expect(html).toContain('1 order cooking now');
    expect(html).toContain('Also cooking 4 for Football &#60;club&#62;, 19:00');
    expect(html).not.toContain('<b></span>');
    expect(html).toContain('Open again');
    // Slots off, or closed for the day: only starting early is left.
    const over = upcomingHtml({ ...slots, editable: false }, [order({})], { list: 'orders', picked: null, now });
    expect(over).toContain('Start now');
    expect(over).not.toMatch(/data-move|data-close-time/);
  });

  it('adds up the food, extras under their dish, most first', () => {
    const fries = { id: 'f', name: 'Fries', quantity: 1, done: false, modifiers: [] };
    expect(foodFor([order({ lines: [fries, ...order({}).lines] }), order({ lines: [{ ...order({}).lines[0]!, quantity: 1, modifiers: [] }] })])).toEqual([
      { name: 'Classic Burger', quantity: 3, extras: [{ text: 'No onion', quantity: 2 }] },
      { name: 'Fries', quantity: 1, extras: [] },
    ]);
  });

  it('offers the other times to move to, and asks before filling one past its limit', () => {
    const html = moveHtml(slots, order({}), null, now);
    expect(html).not.toContain(`data-move-to="${at(18, 15)}"`);
    expect(html).toContain('18:30<span>8 of 8</span>');
    expect(html).not.toContain('data-over');
    expect(moveHtml(slots, order({}), at(18, 30), now)).toContain('18:30 is full');
  });
});
