import type { Role } from '~/db/schema';
import { allows, type Need, type Permission } from '~/modules/staff/permissions';

interface Rule {
  /** Path prefix, matched on whole segments (or `.`-separated action names under `/_actions/`). */
  prefix: string;
  /** What a signed-in person needs (D43); null: no person, only a paired KDS screen. */
  need: Need | null;
  /** A paired KDS screen may also use it: the KDS is a device, not a signed-in person. */
  kds?: boolean;
}

/** Who is asking: a signed-in person (role and permissions), and whether the request comes from a paired KDS. */
export interface Caller {
  user?: { role: Role; can: readonly Permission[] } | null;
  kds?: boolean;
}

/**
 * Most specific first. Anything not listed is public (kiosk, its order polling, login, pairing). Pages and actions
 * check again where one prefix covers several needs (settings sections, kitchen and order actions).
 */
const RULES: readonly Rule[] = [
  // Settings (docs/structure.md): owners only for these sections; the rest need "Change settings".
  { prefix: '/admin/billing', need: 'owner' },
  { prefix: '/admin/settings/business', need: 'owner' },
  { prefix: '/admin/settings/hours', need: 'owner' },
  { prefix: '/admin/settings/locations', need: 'owner' },
  { prefix: '/admin/settings/payments', need: 'owner' },
  { prefix: '/admin/settings/square', need: 'owner' },
  { prefix: '/admin/settings/vat', need: 'owner' },
  { prefix: '/admin/settings/staff', need: 'owner' },
  // Pages of their own under the day-to-day sections; the generic section page checks its section itself.
  { prefix: '/admin/settings/statuses', need: 'settings' },
  { prefix: '/admin/settings/reasons', need: 'settings' },
  { prefix: '/admin/settings/printing', need: 'settings' },
  { prefix: '/admin/settings', need: 'signedIn' },
  { prefix: '/admin/orders', need: 'orders' },
  { prefix: '/admin/upcoming', need: 'orders' },
  { prefix: '/admin/reports', need: 'reports' },
  { prefix: '/admin/items', need: 'menu' },
  { prefix: '/admin/modifiers', need: 'menu' },
  { prefix: '/admin/menus', need: 'menu' },
  { prefix: '/admin/translations', need: 'menu' },
  { prefix: '/admin/stock', need: 'stock' },
  { prefix: '/admin/sold-out', need: 'stock' },
  { prefix: '/admin/devices', need: 'devices' },
  { prefix: '/admin/notifications', need: 'devices' },
  { prefix: '/admin', need: 'signedIn' },
  // The kitchen display is a paired device: signing into the admin doesn't open it. Its sold-out page
  // sends people who are signed in to the admin's own.
  { prefix: '/kds/stock', need: 'stock', kds: true },
  { prefix: '/kds', need: null, kds: true },
  { prefix: '/api/kds', need: null, kds: true },
  { prefix: '/api/reports', need: 'reports' },
  // Kitchen actions: the KDS, and people in the admin with the right permission (each action says which).
  { prefix: '/_actions/kds.', need: 'signedIn', kds: true },
  { prefix: '/_actions/stock.', need: 'stock', kds: true },
  { prefix: '/_actions/printers.', need: 'devices' },
  { prefix: '/_actions/notifications.', need: 'devices' },
  { prefix: '/_actions/orders.', need: 'orders' },
  { prefix: '/_actions/inventory.', need: 'signedIn' },
  { prefix: '/_actions/menu.', need: 'menu' },
  { prefix: '/_actions/settings.', need: 'signedIn' },
  { prefix: '/_actions/staff.', need: 'owner' },
  // Admin search (#36).
  { prefix: '/_actions/search.', need: 'signedIn' },
  // Report an issue (#41): from the admin or the kitchen display.
  { prefix: '/_actions/support.', need: 'signedIn', kds: true },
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
  return rule.need !== null && allows(caller.user, rule.need);
}

/** Kitchen paths, where the middleware looks for a paired KDS screen. */
export function isKdsPath(path: string): boolean {
  return !!ruleFor(path)?.kds;
}

/** Where to go after sign-in: only same-site paths, never `//host` or a full URL. */
export function safeNextPath(next: string | null | undefined, fallback = '/admin'): string {
  // Control characters too: browsers drop a tab or newline, so "/\t/evil.example" would become "//evil.example" (#48).
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\') || /[\x00-\x1f\x7f]/.test(next)) return fallback;
  return next;
}

/** API-like paths get a 401/403 JSON response instead of a redirect to the login page. */
export function isApiPath(path: string): boolean {
  return path.startsWith('/api/') || path.startsWith('/_actions/');
}
