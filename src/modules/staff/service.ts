import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm';
import { removeAllPasskeys } from '~/modules/passkeys/service';
import { devices, users, type Role } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { AppError, notFound } from '~/server/errors';
import { createUser, normaliseEmail, type User, endOtherSessions } from '~/server/auth/auth';
import { clearAttempts, countAttempt } from '~/server/auth/attempts';
import { hashPassword, verifyPassword } from '~/server/auth/password';
import { getOverrides, getSettings, saveOverrides } from '~/modules/settings/service';
import { accessSettings } from '~/modules/settings/groups';
import { disconnectScreen } from '~/modules/live/notify';
import type { Device } from '~/modules/devices/service';

/** The roles a business gives its people (platform accounts run the hosted service and aren't listed). */
export type StaffRole = Exclude<Role, 'platform'>;

/** Wrong PINs allowed on one KDS in 15 minutes, so a PIN can't be guessed. */
export const MAX_WRONG_PINS = 5;
const PIN_WINDOW_MS = 15 * 60_000;
/** An unlocked KDS stays unlocked for a shift. */
export const UNLOCK_MS = 12 * 3600_000;

export async function listStaff(ctx: Ctx): Promise<User[]> {
  return ctx.db.select().from(users).where(eq(users.tenantId, ctx.tenantId)).orderBy(asc(users.name));
}

async function getStaff(ctx: Ctx, id: string): Promise<User> {
  const u = await ctx.db.query.users.findFirst({ where: and(eq(users.tenantId, ctx.tenantId), eq(users.id, id)) });
  if (!u) throw notFound('Person');
  return u;
}

/** Owners left who can sign in, not counting `except`: there must always be one. */
async function otherActiveOwners(ctx: Ctx, except: string): Promise<number> {
  const rows = await ctx.db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.tenantId, ctx.tenantId), eq(users.role, 'owner'), eq(users.disabled, false)));
  return rows.filter((r) => r.id !== except).length;
}

export async function addStaff(ctx: Ctx, input: { name: string; email: string; role: StaffRole; password: string }): Promise<User> {
  const email = normaliseEmail(input.email);
  const existing = await ctx.db.query.users.findFirst({ where: and(eq(users.tenantId, ctx.tenantId), eq(users.email, email)) });
  if (existing) throw new AppError('Someone here already signs in with that email.', 'conflict');
  return createUser(ctx.db, { tenantId: ctx.tenantId, email, name: input.name, role: input.role, password: input.password });
}

/** Change someone's name or role. Nobody changes their own role, and the last owner stays an owner. */
export async function updateStaff(ctx: Ctx, id: string, input: { name: string; role: StaffRole }) {
  const u = await getStaff(ctx, id);
  if (u.role !== input.role) {
    if (u.id === ctx.user?.id) throw new AppError('You can’t change your own role.', 'forbidden');
    if (u.role === 'owner' && (await otherActiveOwners(ctx, u.id)) === 0) throw new AppError('There must always be an owner who can sign in.', 'conflict');
  }
  // A PIN only means something for owners and managers.
  await ctx.db.update(users).set({ name: input.name, role: input.role, ...(input.role === 'staff' ? { pinHash: null } : {}) }).where(eq(users.id, id));
}

/** Stop someone signing in (they're signed out on their next page), or let them back. */
export async function setStaffDisabled(ctx: Ctx, id: string, disabled: boolean) {
  const u = await getStaff(ctx, id);
  if (disabled && u.id === ctx.user?.id) throw new AppError('You can’t turn off your own sign-in.', 'forbidden');
  if (disabled && u.role === 'owner' && (await otherActiveOwners(ctx, u.id)) === 0) throw new AppError('There must always be an owner who can sign in.', 'conflict');
  await ctx.db.update(users).set({ disabled }).where(eq(users.id, id));
}

/**
 * A new password for someone else, for when they've lost their phone or forgotten it: their passkeys go and they're
 * signed out everywhere (#48, D77). Your own is changed on Your account, which asks for the current one.
 */
export async function setStaffPassword(ctx: Ctx, id: string, password: string) {
  await getStaff(ctx, id);
  if (id === ctx.user?.id) throw new AppError('Change your own password on Your account.', 'forbidden');
  await ctx.db.batch([ctx.db.update(users).set({ passwordHash: await hashPassword(password) }).where(eq(users.id, id)), removeAllPasskeys(ctx.db, id)]);
  await endOtherSessions(ctx.db, id);
}

/** Owners' and managers' PINs (they approve refunds on the KDS when the business asks): unique, so they say who. */
export async function setStaffPin(ctx: Ctx, id: string, pin: string | null) {
  const u = await getStaff(ctx, id);
  if (pin && u.role === 'staff') throw new AppError('Only owners and managers have a PIN.', 'invalid');
  if (pin && (await pinHolder(ctx, pin, id))) throw new AppError('Someone else uses that PIN. Choose another.', 'conflict');
  await ctx.db.update(users).set({ pinHash: pin ? await hashPassword(pin) : null }).where(eq(users.id, id));
}

/** The owner or manager (who can sign in) whose PIN this is. */
async function pinHolder(ctx: Ctx, pin: string, except?: string): Promise<User | null> {
  const holders = await ctx.db
    .select()
    .from(users)
    .where(and(eq(users.tenantId, ctx.tenantId), inArray(users.role, ['owner', 'manager']), eq(users.disabled, false), isNotNull(users.pinHash)));
  for (const u of holders) if (u.id !== except && (await verifyPassword(pin, u.pinHash!))) return u;
  return null;
}

/**
 * Count a wrong PIN on this KDS; refuse once there have been too many. Each PIN has its own count: the screen PIN,
 * which all staff know, must not clear the count of wrong manager PINs (#48).
 */
async function guardPinTries<T>(ctx: Ctx, device: Device, kind: 'screen' | 'manager', check: () => Promise<T | null>): Promise<T> {
  const subject = `pin:${kind}:${ctx.tenantId}:${device.id}`;
  if (!(await countAttempt(ctx.db, [{ subject, max: MAX_WRONG_PINS }], PIN_WINDOW_MS))) throw new AppError('Too many wrong PINs. Wait 15 minutes, then try again.', 'forbidden');
  const found = await check();
  if (found === null) throw new AppError('That PIN isn’t right.', 'forbidden');
  await clearAttempts(ctx.db, subject);
  return found;
}

/** Giving money back on the KDS needs a manager's PIN (D43, D75): who approved it, or an error. */
export async function approverByPin(ctx: Ctx, device: Device, pin: string | undefined): Promise<User> {
  if (!pin) throw new AppError('An owner or manager needs to enter their PIN to give money back.', 'forbidden');
  return guardPinTries(ctx, device, 'manager', () => pinHolder(ctx, pin));
}

/** Set or clear the KDS screen PIN (one for the business). */
export async function setKdsPin(ctx: Ctx, pin: string | null) {
  const current = await getOverrides(ctx, accessSettings, 'account', ctx.tenantId);
  await saveOverrides(ctx, accessSettings, 'account', ctx.tenantId, { ...current, kdsPinHash: pin ? await hashPassword(pin) : null });
  if (!pin) return;
  // Screens already open lock now, not at their next refresh (D75).
  const screens = await ctx.db.select({ id: devices.id }).from(devices).where(and(eq(devices.tenantId, ctx.tenantId), eq(devices.kind, 'kds')));
  await Promise.all(screens.map((s) => disconnectScreen(ctx.tenantId, s.id)));
}

/** Whether this KDS must be unlocked before it shows anything: there's a screen PIN and it isn't unlocked. */
export function isLocked(device: Device, pinHash: string | null): boolean {
  if (!pinHash) return false;
  const until = device.info?.unlockedUntil;
  return !until || Date.parse(until) < Date.now();
}

/** Unlock a KDS with the screen PIN, for a shift. */
export async function unlockKds(ctx: Ctx, device: Device, pin: string) {
  const { kdsPinHash } = await getSettings(ctx, accessSettings);
  if (!kdsPinHash) return;
  await guardPinTries(ctx, device, 'screen', async () => ((await verifyPassword(pin, kdsPinHash)) ? true : null));
  await ctx.db.update(devices).set({ info: { ...device.info, unlockedUntil: new Date(Date.now() + UNLOCK_MS).toISOString() } }).where(eq(devices.id, device.id));
}

/** Lock a KDS now (staff leaving it, end of the day). */
export async function lockKds(ctx: Ctx, device: Device) {
  const { unlockedUntil: _, ...info } = device.info ?? {};
  await ctx.db.update(devices).set({ info }).where(eq(devices.id, device.id));
  await disconnectScreen(ctx.tenantId, device.id);
}
