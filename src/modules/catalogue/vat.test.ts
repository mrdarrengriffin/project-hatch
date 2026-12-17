import { describe, expect, it } from 'vitest';
import { bpToPercent, percentToBp } from './vat';

describe('percentToBp', () => {
  it.each([
    ['20', 2000],
    ['20%', 2000],
    [' 5 % ', 500],
    ['5.5', 550],
    ['12.25', 1225],
    ['0', 0],
    ['100', 10_000],
  ])('%j → %i', (raw, bp) => {
    expect(percentToBp(raw)).toBe(bp);
  });

  it.each(['', 'twenty', '-5', '101', '5.555', '1e2'])('refuses %j', (raw) => {
    expect(percentToBp(raw)).toBeNull();
  });
});

describe('bpToPercent', () => {
  it.each([
    [2000, '20'],
    [550, '5.5'],
    [1225, '12.25'],
    [0, '0'],
  ])('%i → %s', (bp, text) => {
    expect(bpToPercent(bp)).toBe(text);
    expect(percentToBp(text)).toBe(bp);
  });
});
