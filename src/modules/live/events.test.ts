import { describe, expect, it } from 'vitest';
import { audiencesFor, isAudience, publicEcho, type TruckEvent } from './events';

describe('audiencesFor', () => {
  it('sends order and stock events to signed-in KDS sockets only', () => {
    const events: TruckEvent[] = [
      { type: 'order.changed', brandId: 'b1', orderId: 'o1' },
      { type: 'stock.low', brandId: 'b1', items: [] },
      { type: 'alerts.changed', brandId: 'b1' },
    ];
    for (const e of events) expect(audiencesFor(e)).toEqual(['kds']);
  });

  it('sends menu and ordering changes to everyone', () => {
    expect(audiencesFor({ type: 'menu.changed' })).toEqual(['kds', 'menu']);
    expect(audiencesFor({ type: 'ordering.changed', brandId: 'b1' })).toEqual(['kds', 'menu']);
  });

  it('tells kiosks only that the queue moved, never which order', () => {
    const echo = publicEcho({ type: 'order.changed', brandId: 'b1', orderId: 'o1' });
    expect(echo).toEqual({ type: 'queue.changed', brandId: 'b1' });
    expect(audiencesFor(echo!)).toEqual(['menu']);
    expect(publicEcho({ type: 'menu.changed' })).toBeNull();
  });

  it('only accepts known audiences', () => {
    expect(isAudience('kds')).toBe(true);
    expect(isAudience('menu')).toBe(true);
    expect(isAudience('admin')).toBe(false);
    expect(isAudience(null)).toBe(false);
  });
});
