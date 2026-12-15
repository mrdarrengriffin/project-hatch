import { describe, expect, it } from 'vitest';
import { audiencesFor, isAudience, type TruckEvent } from './events';

describe('audiencesFor', () => {
  it('sends order and stock events to signed-in KDS sockets only', () => {
    const events: TruckEvent[] = [
      { type: 'order.changed', brandId: 'b1', orderId: 'o1' },
      { type: 'stock.low', brandId: 'b1', items: [] },
    ];
    for (const e of events) expect(audiencesFor(e)).toEqual(['kds']);
  });

  it('sends menu and ordering changes to everyone', () => {
    expect(audiencesFor({ type: 'menu.changed' })).toEqual(['kds', 'menu']);
    expect(audiencesFor({ type: 'ordering.changed', brandId: 'b1' })).toEqual(['kds', 'menu']);
  });

  it('only accepts known audiences', () => {
    expect(isAudience('kds')).toBe(true);
    expect(isAudience('menu')).toBe(true);
    expect(isAudience('admin')).toBe(false);
    expect(isAudience(null)).toBe(false);
  });
});
