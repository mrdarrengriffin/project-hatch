import { describe, expect, it } from 'vitest';
import { ISSUE_AREAS, issueRef, needsOrder, severityName } from './rules';

describe('report an issue', () => {
  it('words how bad it is for the area chosen', () => {
    expect(severityName('printing', 'stopped')).toBe('Nothing is printing');
    expect(severityName('payment', 'broken')).toBe('A payment or refund went wrong');
    // No area offers "can't take orders or payments" except the catch-all.
    expect(severityName('printing', 'stopped')).not.toMatch(/payments/);
    for (const a of ISSUE_AREAS) expect(severityName(a, 'fyi')).toBe('Just letting you know');
  });

  it('asks which order only for orders and payments', () => {
    expect(ISSUE_AREAS.filter(needsOrder)).toEqual(['order', 'payment']);
  });

  it('quotes reports as R-number', () => {
    expect(issueRef(42)).toBe('R-42');
  });
});
