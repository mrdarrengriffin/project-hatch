import { describe, expect, it } from 'vitest';
import { canAccess, safeNextPath } from '~/server/auth/guard';
import { normaliseEmail } from '~/server/auth/auth';

describe('canAccess', () => {
  // [path, role of a signed-in person, from a paired KDS screen, allowed]
  it.each([
    ['/', null, false, true],
    ['/kiosk', null, false, true],
    ['/pair', null, false, true],
    ['/api/orders/abc', null, false, true],
    ['/_actions/checkout', null, false, true],
    ['/login', null, false, true],
    // The KDS is a paired device (D43): no signed-in person opens it, not even the owner.
    ['/kds', null, false, false],
    ['/kds', 'staff', false, false],
    ['/kds', 'owner', false, false],
    ['/kds', null, true, true],
    ['/api/kds/orders', null, false, false],
    ['/api/kds/ticket', null, true, true],
    ['/kds/stock', null, true, true],
    ['/kds/stock', 'manager', false, true],
    ['/kds/stock', 'staff', false, false],
    ['/_actions/kds.advance', null, false, false],
    ['/_actions/kds.advance', 'staff', false, false],
    ['/_actions/kds.advance', null, true, true],
    // Managers manage devices and stock from the admin with the same actions.
    ['/_actions/kds.renameDevice', 'manager', false, true],
    ['/_actions/stock.setCounts', 'manager', false, true],
    ['/_actions/stock.setSoldOut', null, true, true],
    ['/admin', 'staff', false, false],
    ['/admin', null, true, false],
    ['/_actions/menu.saveProduct', 'staff', false, false],
    ['/_actions/menu.saveProduct', null, true, false],
    ['/_actions/menu.saveProduct', 'owner', false, true],
    ['/media/abc.jpg', null, false, true],
    ['/admin/menu', 'owner', false, true],
    ['/admin', 'platform', false, true],
    // Whole-segment matching: lookalike paths aren't caught by, or escape, a rule.
    ['/kdsx', null, false, true],
    ['/administrator', null, false, true],
  ] as const)('%s as %s (KDS %s) → %s', (path, role, kds, allowed) => {
    expect(canAccess(path, { role, kds })).toBe(allowed);
  });
});

describe('safeNextPath', () => {
  it.each([
    ['/admin/items?x=1', '/admin/items?x=1'],
    ['/admin', '/admin'],
    [null, '/admin'],
    ['', '/admin'],
    ['https://evil.example', '/admin'],
    ['//evil.example', '/admin'],
    ['/\\evil.example', '/admin'],
    ['admin', '/admin'],
  ])('%j → %s', (next, expected) => {
    expect(safeNextPath(next)).toBe(expected);
  });
});

describe('normaliseEmail', () => {
  it('trims and lower-cases', () => {
    expect(normaliseEmail('  Owner@Example.COM ')).toBe('owner@example.com');
  });
});
