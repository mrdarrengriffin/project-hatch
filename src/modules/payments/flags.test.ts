import { describe, expect, it } from 'vitest';
import { isTestMode, refundFlag } from './flags';

describe('isTestMode', () => {
  it('is on only in test mode with a sandbox connection', () => {
    expect(isTestMode('sandbox', [{ environment: 'sandbox' }])).toBe(true);
    expect(isTestMode('sandbox', [{ environment: 'production' }, { environment: 'sandbox' }])).toBe(true);
  });
  it('is off live, and with no test connection (the dev simulator)', () => {
    expect(isTestMode('production', [{ environment: 'sandbox' }])).toBe(false);
    expect(isTestMode('sandbox', [])).toBe(false);
    expect(isTestMode('sandbox', [{ environment: 'production' }])).toBe(false);
  });
});

describe('refundFlag', () => {
  const r = (state: string, at: number) => ({ state, createdAt: new Date(at) });
  it('is nothing without refunds or when all completed', () => {
    expect(refundFlag([])).toBe(null);
    expect(refundFlag([r('completed', 1), r('completed', 2)])).toBe(null);
  });
  it('says pending while any refund is pending', () => {
    expect(refundFlag([r('completed', 1), r('pending', 2)])).toBe('pending');
    expect(refundFlag([r('pending', 1), r('failed', 2)])).toBe('pending');
  });
  it('says failed when the latest refund failed', () => {
    expect(refundFlag([r('completed', 1), r('failed', 2)])).toBe('failed');
    expect(refundFlag([r('failed', 2), r('completed', 1)])).toBe('failed');
  });
  it('clears a failure once a later refund went through', () => {
    expect(refundFlag([r('failed', 1), r('completed', 2)])).toBe(null);
  });
});
