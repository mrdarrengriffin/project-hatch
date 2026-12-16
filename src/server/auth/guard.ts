import type { Role } from '~/db/schema';

/** Who may do what (design §8). Managers run service; owners also edit the catalogue and settings. */
export const STAFF_ROLES: readonly Role[] = ['owner', 'manager', 'staff', 'platform'];
export const MANAGER_ROLES: readonly Role[] = ['owner', 'manager', 'platform'];
export const OWNER_ROLES: readonly Role[] = ['owner', 'platform'];
const STAFF = STAFF_ROLES;
const MANAGERS = MANAGER_ROLES;
const OWNERS = OWNER_ROLES;

interface Rule {
  /** Path prefix, matched on whole segments (or `.`-separated action names under `/_actions/`). */
  prefix: string;
  roles: readonly Role[];
}

/** Most specific first. Anything not listed is public (kiosk, its order polling, login). */
const RULES: readonly Rule[] = [
  // Settings (docs/structure.md): owners only for these sections; managers for the rest (each section page and
  // action checks again).
  { prefix: '/admin/settings/business', roles: OWNERS },
  { prefix: '/admin/settings/locations', roles: OWNERS },
  { prefix: '/admin/settings/payments', roles: OWNERS },
  { prefix: '/admin/settings/square', roles: OWNERS },
  { prefix: '/admin/settings/vat', roles: OWNERS },
  { prefix: '/admin/settings/staff', roles: OWNERS },
  { prefix: '/admin/settings', roles: MANAGERS },
  { prefix: '/admin', roles: MANAGERS },
  { prefix: '/kds', roles: STAFF },
  { prefix: '/api/kds', roles: STAFF },
  { prefix: '/api/reports', roles: MANAGERS },
  { prefix: '/_actions/kds.', roles: STAFF },
  { prefix: '/_actions/stock.', roles: STAFF },
  { prefix: '/_actions/orders.', roles: MANAGERS },
  { prefix: '/_actions/inventory.', roles: MANAGERS },
  { prefix: '/_actions/menu.', roles: OWNERS },
  { prefix: '/_actions/settings.', roles: MANAGERS },
];

function matches(path: string, prefix: string): boolean {
  if (prefix.endsWith('.')) return path.startsWith(prefix);
  return path === prefix || path.startsWith(`${prefix}/`);
}

/** Roles allowed on this path, or null when it is public. */
export function requiredRoles(path: string): readonly Role[] | null {
  return RULES.find((r) => matches(path, r.prefix))?.roles ?? null;
}

export function canAccess(path: string, role: Role | null | undefined): boolean {
  const roles = requiredRoles(path);
  if (!roles) return true;
  return !!role && roles.includes(role);
}

/** Where to go after sign-in: only same-site paths, never `//host` or a full URL. */
export function safeNextPath(next: string | null | undefined, fallback = '/kds'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback;
  return next;
}

/** API-like paths get a 401/403 JSON response instead of a redirect to the login page. */
export function isApiPath(path: string): boolean {
  return path.startsWith('/api/') || path.startsWith('/_actions/');
}
