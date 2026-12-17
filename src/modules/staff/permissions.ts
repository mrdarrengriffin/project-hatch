import type { Role } from '../../db/schema';

/**
 * What a signed-in person may do in the admin (D43). Owners can do everything; each business chooses what managers
 * and staff can do (Settings, Staff and access). Business details, locations, payments, VAT and staff are the
 * owner's alone.
 */
export const PERMISSIONS = {
  orders: 'See orders',
  refunds: 'Cancel, refund and give orders free',
  reports: 'See takings and reports',
  menu: 'Edit items, extras, menus and recipes',
  stock: 'Stock counts, deliveries and sold out',
  devices: 'Pair and manage devices',
  settings: 'Change settings (kiosk, kitchen display, printing, statuses, reasons)',
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as Permission[];

/** What a request needs: a permission, the owner, or just someone signed in to this business. */
export type Need = Permission | 'owner' | 'signedIn';

export type RolePermissions = Record<Permission, boolean>;

/** Out of the box: managers run service (everything but the menu); staff see orders and do stock. */
export const DEFAULT_PERMISSIONS: Record<'manager' | 'staff', RolePermissions> = {
  manager: { orders: true, refunds: true, reports: true, menu: false, stock: true, devices: true, settings: true },
  staff: { orders: true, refunds: false, reports: false, menu: false, stock: true, devices: false, settings: false },
};

const isOwner = (role: Role) => role === 'owner' || role === 'platform';

/** Everything this role may do, given the business's choices. */
export function permissionsFor(role: Role, chosen: Record<'manager' | 'staff', RolePermissions>): Permission[] {
  if (isOwner(role)) return [...PERMISSION_KEYS];
  return PERMISSION_KEYS.filter((p) => chosen[role]?.[p]);
}

/** Whether a signed-in person meets a need. */
export function allows(user: { role: Role; can: readonly Permission[] } | null | undefined, need: Need): boolean {
  if (!user) return false;
  if (need === 'signedIn' || isOwner(user.role)) return true;
  if (need === 'owner') return false;
  return user.can.includes(need);
}
