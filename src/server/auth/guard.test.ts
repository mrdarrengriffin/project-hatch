import { describe, expect, it } from 'vitest';
import { canAccess, safeNextPath } from '~/server/auth/guard';
import { normaliseEmail } from '~/server/auth/auth';
import { DEFAULT_PERMISSIONS, permissionsFor } from '~/modules/staff/permissions';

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
    ['/kds/stock', 'staff', false, true],
    ['/admin/sold-out', 'staff', false, true],
    ['/admin/sold-out', null, false, false],
    ['/_actions/kds.advance', null, false, false],
    ['/_actions/kds.advance', null, true, true],
    // Kitchen actions are also the admin's (devices, stock); each action checks the exact permission itself.
    ['/_actions/kds.renameDevice', 'manager', false, true],
    ['/_actions/stock.setCounts', 'manager', false, true],
    ['/_actions/stock.setSoldOut', null, true, true],
    // With Hatch's default choices: staff see orders and stock, not reports, the menu or settings sections.
    ['/admin', 'staff', false, true],
    ['/admin/orders', 'staff', false, true],
    ['/admin/reports', 'staff', false, false],
    ['/admin/reports', 'manager', false, true],
    ['/admin/items', 'manager', false, false],
    ['/admin/devices', 'staff', false, false],
    ['/admin/settings/staff', 'manager', false, false],
    ['/admin/settings/staff', 'owner', false, true],
    ['/_actions/staff.addStaff', 'manager', false, false],
    // Report an issue: anyone signed in, and the paired KDS; nobody else.
    ['/_actions/support.report', 'staff', false, true],
    ['/_actions/support.report', null, true, true],
    ['/_actions/support.report', null, false, false],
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
    const user = role ? { role, can: permissionsFor(role, DEFAULT_PERMISSIONS) } : null;
    expect(canAccess(path, { user, kds })).toBe(allowed);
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
    ['/\t/evil.example', '/admin'],
    ['/\n/evil.example', '/admin'],
  ])('%j → %s', (next, expected) => {
    expect(safeNextPath(next)).toBe(expected);
  });
});

describe('normaliseEmail', () => {
  it('trims and lower-cases', () => {
    expect(normaliseEmail('  Owner@Example.COM ')).toBe('owner@example.com');
  });
});
