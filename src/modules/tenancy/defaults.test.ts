import { describe, expect, it } from 'vitest';
import { DEFAULT_REASONS, DEFAULT_STATUSES, sortWithinKind } from './defaults';

describe('new business defaults', () => {
  it('numbers reasons within each kind', () => {
    const sorted = sortWithinKind(DEFAULT_REASONS);
    expect(sorted.filter((r) => r.kind === 'void').map((r) => r.sort)).toEqual([1, 2, 3]);
    expect(sorted.filter((r) => r.kind === 'comp').map((r) => r.sort)).toEqual([1]);
  });

  it('starts orders in an alerting status and ends them in a closed one', () => {
    expect(DEFAULT_STATUSES[0].alerting).toBe(true);
    expect(DEFAULT_STATUSES.at(-1)!.closed).toBe(true);
    expect(DEFAULT_STATUSES.filter((s) => s.closed)).toHaveLength(1);
  });
});
