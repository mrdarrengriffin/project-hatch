import { describe, expect, it } from 'vitest';
import { allows, DEFAULT_PERMISSIONS, permissionsFor, PERMISSION_KEYS } from './permissions';

describe('permissionsFor', () => {
  it('gives owners everything, whatever the business chose', () => {
    const none = { manager: { ...DEFAULT_PERMISSIONS.manager, reports: false }, staff: DEFAULT_PERMISSIONS.staff };
    expect(permissionsFor('owner', none)).toEqual(PERMISSION_KEYS);
  });
  it('follows the business’s choices for managers and staff', () => {
    const chosen = { manager: { ...DEFAULT_PERMISSIONS.manager, refunds: false }, staff: { ...DEFAULT_PERMISSIONS.staff, reports: true } };
    expect(permissionsFor('manager', chosen)).not.toContain('refunds');
    expect(permissionsFor('staff', chosen)).toContain('reports');
    expect(permissionsFor('staff', chosen)).not.toContain('menu');
  });
});

describe('allows', () => {
  const staff = { role: 'staff' as const, can: permissionsFor('staff', DEFAULT_PERMISSIONS) };
  it.each([
    ['orders', true],
    ['refunds', false],
    ['owner', false],
    ['signedIn', true],
  ] as const)('staff, %s → %s', (need, allowed) => {
    expect(allows(staff, need)).toBe(allowed);
  });
  it('owner-only things are the owner’s alone', () => {
    expect(allows({ role: 'manager', can: PERMISSION_KEYS }, 'owner')).toBe(false);
    expect(allows({ role: 'owner', can: [] }, 'owner')).toBe(true);
  });
  it('nobody signed in can do nothing', () => {
    expect(allows(null, 'signedIn')).toBe(false);
  });
});
