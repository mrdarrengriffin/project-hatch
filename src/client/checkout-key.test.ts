import { describe, expect, it } from 'vitest';
import { CheckoutKey } from './checkout-key';

describe('CheckoutKey', () => {
  it('repeats the key for the same order until answered, and changes it for a different order', () => {
    const k = new CheckoutKey();
    const a = k.for({ lines: [1], tender: 'card' });
    expect(k.for({ lines: [1], tender: 'card' })).toBe(a);
    const b = k.for({ lines: [1, 2], tender: 'card' });
    expect(b).not.toBe(a);
    k.answered();
    expect(k.for({ lines: [1, 2], tender: 'card' })).not.toBe(b);
  });
});
