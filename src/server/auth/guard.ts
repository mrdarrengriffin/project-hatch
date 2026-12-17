import type { Role } from '~/db/schema';

/** Who may do what (design §8). Managers run service; owners also edit the catalogue and settings. */
export const STAFF_ROLES: readonly Role[] = ['owner', 'manager', 'staff', 'platform'];
export const MANAGER_ROLES: readonly Role[] = ['owner', 'manager', 'platform'];
export const OWNER_ROLES: readonly Role[] = ['owner', 'platform'];
const MANAGERS = MANAGER_ROLES;
const OWNERS = OWNER_ROLES;

interface Rule {
  /** Path prefix, matched on whole segments (or `.`-separated action names under `/_actions/`). */
  prefix: string;
  roles: readonly Role[];
  /** A paired KDS screen may also use it (D43): the KDS is a device, not a signed-in person. */
  kds?: boolean;
}

/** Who is asking: a signed-in person's role, and whether the request comes from a paired KDS screen. */
export interface Caller {
  role?: Role | null;
  kds?: boolean;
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
  // The kitchen display is a paired device (D43): signing into the admin doesn't open it. Its sold-out page is also
  // the admin's (Menu, Sold out).
  { prefix: '/kds/stock', roles: MANAGERS, kds: true },
  { prefix: '/kds', roles: [], kds: true },
  { prefix: '/api/kds', roles: [], kds: true },
  { prefix: '/api/reports', roles: MANAGERS },
  // Kitchen actions: the KDS, and managers from the admin (devices, stock counts).
  { prefix: '/_actions/kds.', roles: MANAGERS, kds: true },
  { prefix: '/_actions/stock.', roles: MANAGERS, kds: true },
  { prefix: '/_actions/orders.', roles: MANAGERS },
  { prefix: '/_actions/inventory.', roles: MANAGERS },
  { prefix: '/_actions/menu.', roles: OWNERS },
  { prefix: '/_actions/settings.', roles: MANAGERS },
];

function matches(path: string, prefix: string): boolean {
  if (prefix.endsWith('.')) return path.startsWith(prefix);
  return path === prefix || path.startsWith(`${prefix}/`);
}

/** The rule for this path, or null when it is public. */
export function ruleFor(path: string): Rule | null {
  return RULES.find((r) => matches(path, r.prefix)) ?? null;
}

export function canAccess(path: string, caller: Caller): boolean {
  const rule = ruleFor(path);
  if (!rule) return true;
  if (rule.kds && caller.kds) return true;
  return !!caller.role && rule.roles.includes(caller.role);
}

/** Kitchen paths, where the middleware looks for a paired KDS screen. */
export function isKdsPath(path: string): boolean {
  return !!ruleFor(path)?.kds;
}

/** Where to go after sign-in: only same-site paths, never `//host` or a full URL. */
export function safeNextPath(next: string | null | undefined, fallback = '/admin'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback;
  return next;
}

/** API-like paths get a 401/403 JSON response instead of a redirect to the login page. */
export function isApiPath(path: string): boolean {
  return path.startsWith('/api/') || path.startsWith('/_actions/');
}
