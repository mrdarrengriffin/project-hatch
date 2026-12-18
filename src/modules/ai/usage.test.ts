import { describe, expect, it } from 'vitest';
import { costPerUsed, formatUsd, modelName, monthName, monthRange, pickMonth, shiftMonth, summariseUsage, type UsageGroup } from './usage';

const group = (g: Partial<UsageGroup>): UsageGroup => ({
  tenantId: 't1',
  feature: 'menu-photos',
  model: 'flux-2-max',
  status: 'used',
  runs: 1,
  costMicros: 0,
  unpriced: 0,
  ...g,
});

describe('AI usage summary', () => {
  it('counts runs by how they ended and adds up costs', () => {
    const { totals } = summariseUsage([
      group({ status: 'used', runs: 3, costMicros: 300_000 }),
      group({ status: 'discarded', runs: 1, costMicros: 100_000 }),
      group({ status: 'ready', runs: 1, costMicros: 0, unpriced: 1 }),
      group({ status: 'refused', runs: 2, costMicros: 2_000 }),
      group({ status: 'failed', runs: 1 }),
    ]);
    expect(totals).toEqual({ runs: 8, used: 3, notUsed: 2, refused: 2, failed: 1, costMicros: 402_000, unpriced: 1 });
    expect(costPerUsed(totals)).toBe(134_000);
  });

  it('groups by business and feature, and by model, dearest first', () => {
    const summary = summariseUsage([
      group({ tenantId: 'a', model: 'flux-3.1', costMicros: 50_000 }),
      group({ tenantId: 'b', model: 'flux-2-max', costMicros: 400_000 }),
      group({ tenantId: 'b', model: 'flux-3.1', status: 'discarded', costMicros: 50_000 }),
    ]);
    expect(summary.byBusinessFeature.map((r) => [r.key.tenantId, r.runs, r.costMicros])).toEqual([
      ['b', 2, 450_000],
      ['a', 1, 50_000],
    ]);
    expect(summary.byModel.map((r) => [r.key, r.runs])).toEqual([
      ['flux-2-max', 1],
      ['flux-3.1', 2],
    ]);
  });

  it('has no cost per photo when none were kept', () => {
    expect(costPerUsed(summariseUsage([group({ status: 'discarded' })]).totals)).toBeNull();
  });
});

describe('AI usage display', () => {
  it('shows dollars, and tiny amounts as under a cent', () => {
    expect(formatUsd(0)).toBe('$0.00');
    expect(formatUsd(1_200)).toBe('<$0.01');
    expect(formatUsd(1_234_567)).toBe('$1.23');
  });

  it('names models that have left the catalogue by their id', () => {
    expect(modelName('flux-3.1')).toBe('FLUX 3.1');
    expect(modelName('retired-model')).toBe('retired-model');
  });
});

describe('AI usage months', () => {
  it('reads a month from the address, or uses the current London month', () => {
    expect(pickMonth('2026-11')).toBe('2026-11');
    // 00:30 on 1 July in London is still 30 June in UTC.
    expect(pickMonth(null, new Date('2026-06-30T23:30:00Z'))).toBe('2026-07');
    expect(pickMonth('2026-13', new Date('2026-12-18T12:00:00Z'))).toBe('2026-12');
  });

  it('moves across years', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });

  it('runs from London midnight to London midnight', () => {
    expect(monthRange('2026-07')).toEqual({ from: new Date('2026-06-30T23:00:00Z'), to: new Date('2026-07-31T23:00:00Z') });
    expect(monthRange('2026-12')).toEqual({ from: new Date('2026-12-01T00:00:00Z'), to: new Date('2027-01-01T00:00:00Z') });
    expect(monthName('2026-12')).toBe('December 2026');
  });
});
