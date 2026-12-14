import { describe, expect, it } from 'vitest';
import { canAccess, safeNextPath } from '../src/server/auth/guard';
import { normaliseEmail } from '../src/server/auth/auth';

describe('canAccess', () => {
  it.each([
    ['/', null, true],
    ['/kiosk', null, true],
    ['/api/orders/abc', null, true],
    ['/_actions/checkout', null, true],
    ['/login', null, true],
    ['/kds', null, false],
    ['/kds', 'staff', true],
    ['/api/kds/orders', null, false],
    ['/api/kds/ticket', 'staff', true],
    ['/_actions/kds.advance', null, false],
    ['/_actions/kds.advance', 'staff', true],
    ['/admin', 'staff', false],
    ['/_actions/menu.saveProduct', 'staff', false],
    ['/_actions/menu.saveProduct', null, false],
    ['/_actions/menu.saveProduct', 'owner', true],
    ['/_actions/stock.setProductSoldOut', null, false],
    ['/_actions/stock.setProductSoldOut', 'staff', true],
    ['/kds/stock', null, false],
    ['/kds/stock', 'staff', true],
    ['/media/abc.jpg', null, true],
    ['/admin/menu', 'owner', true],
    ['/admin', 'platform', true],
    // Whole-segment matching: lookalike paths aren't caught by, or escape, a rule.
    ['/kdsx', null, true],
    ['/administrator', null, true],
  ] as const)('%s as %s → %s', (path, role, allowed) => {
    expect(canAccess(path, role)).toBe(allowed);
  });
});

describe('safeNextPath', () => {
  it.each([
    ['/kds?x=1', '/kds?x=1'],
    ['/admin', '/admin'],
    [null, '/kds'],
    ['', '/kds'],
    ['https://evil.example', '/kds'],
    ['//evil.example', '/kds'],
    ['/\\evil.example', '/kds'],
    ['kds', '/kds'],
  ])('%j → %s', (next, expected) => {
    expect(safeNextPath(next)).toBe(expected);
  });
});

describe('normaliseEmail', () => {
  it('trims and lower-cases', () => {
    expect(normaliseEmail('  Owner@Example.COM ')).toBe('owner@example.com');
  });
});
