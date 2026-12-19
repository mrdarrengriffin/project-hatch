import { describe, expect, it } from 'vitest';
import { windowOffer } from './window';

describe('pay at the window', () => {
  it('offers the card machine and cash at the window, as before', () => {
    const o = windowOffer({ cardReady: true, cashAccepted: true, windowCard: true });
    expect(o).toMatchObject({ card: true, window: true, windowBy: 'cash', note: null, dueHow: ' in cash' });
    expect(o.howPay).toBe('Pay by card here, or cash at the window');
  });

  it('takes cards at the window only when the card machine can’t', () => {
    expect(windowOffer({ cardReady: true, cashAccepted: false, windowCard: true })).toMatchObject({ card: true, window: false, howPay: 'Pay by card here' });
    const down = windowOffer({ cardReady: false, cashAccepted: false, windowCard: true });
    expect(down).toMatchObject({ card: false, window: true, windowBy: 'card', dueHow: ' by card', howPay: 'Pay by card at the window' });
    expect(down.note).toContain('pay by card at the window');
  });

  it('offers card or cash at the window when the card machine is down and cash is taken', () => {
    const o = windowOffer({ cardReady: false, cashAccepted: true, windowCard: true });
    expect(o).toMatchObject({ window: true, windowBy: 'either', dueHow: '', howPay: 'Pay at the window, by card or cash' });
    expect(o.note).toContain('by card or cash');
  });

  it('is cash only when cards at the window are off', () => {
    expect(windowOffer({ cardReady: false, cashAccepted: true, windowCard: false })).toMatchObject({ windowBy: 'cash', note: 'Cash only right now: please pay at the window.' });
  });

  it('says to order at the window when nothing can be taken', () => {
    const o = windowOffer({ cardReady: false, cashAccepted: false, windowCard: false });
    expect(o).toMatchObject({ card: false, window: false, howPay: 'Order at the window' });
    expect(o.note).toContain("can't take payments");
  });
});
