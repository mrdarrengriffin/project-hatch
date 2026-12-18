import { describe, expect, it } from 'vitest';
import { counted, jobRun, mergeRuns, nextScheduledRun } from './rules';

const summary = counted('unpaid order', 'unpaid orders', 'expired');

describe('scheduled job runs', () => {
  it('puts what a run did into words', () => {
    expect(jobRun(1, 5, false, { count: 3, summary }).text).toBe('3 unpaid orders expired');
    expect(jobRun(1, 5, false, { count: 1, summary }).text).toBe('1 unpaid order expired');
    expect(jobRun(1, 5, false, { count: 0, summary }).text).toBe('Nothing to do');
    expect(jobRun(1, 5, true, { count: undefined, summary })).toEqual({ at: 1, ms: 5, ok: true, text: 'Done', manual: true });
  });

  it('keeps the reason a run failed', () => {
    expect(jobRun(1, 5, false, { error: new Error('Square said no') })).toMatchObject({ ok: false, text: 'Square said no' });
    expect(jobRun(1, 5, false, { error: 'x'.repeat(500) }).text).toHaveLength(200);
  });

  it('never lets an older run replace a newer one', () => {
    const run = (at: number) => jobRun(at, 1, false, { count: 0, summary });
    const merged = mergeRuns({ a: run(10), b: run(10) }, { a: run(20), b: run(5), c: run(1) });
    expect([merged.a!.at, merged.b!.at, merged.c!.at]).toEqual([20, 10, 1]);
  });
});

describe('next scheduled run', () => {
  it('is the next 5-minute mark', () => {
    expect(nextScheduledRun(Date.parse('2026-12-18T23:28:18Z')).toISOString()).toBe('2026-12-18T23:30:00.000Z');
    expect(nextScheduledRun(Date.parse('2026-12-18T23:30:00Z')).toISOString()).toBe('2026-12-18T23:35:00.000Z');
    expect(nextScheduledRun(Date.parse('2026-12-18T23:58:00Z')).toISOString()).toBe('2026-12-19T00:00:00.000Z');
  });
});
