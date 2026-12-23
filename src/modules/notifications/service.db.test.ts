import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { startTestDb } from '~/test/d1';
import type { Ctx } from '~/server/context';
import { devices, notifications, tradingSessions, type KioskReport } from '~/db/schema';
import { checkDevices, clearKitchen, kitchenAlerts, listNotifications, markKitchenSeen, markRead, purgeOldNotifications, unreadCount } from './service';

let t: Awaited<ReturnType<typeof startTestDb>>;
let demo: Ctx;
beforeAll(async () => {
  t = await startTestDb();
  demo = await t.ctxFor('t_demo');
}, 30_000);
afterAll(() => t?.stop());

const START = Date.now() - 60 * 60_000;
const at = (min: number) => new Date(START + min * 60_000);
const seen = (id: string, min: number) => t.db.update(devices).set({ lastSeenAt: at(min) }).where(eq(devices.id, id));
const rows = () => t.db.select().from(notifications);

beforeEach(async () => {
  await t.db.delete(notifications);
  await t.db.delete(devices);
  await t.db.update(tradingSessions).set({ state: 'closed', closedAt: new Date() });
  await t.db.insert(tradingSessions).values({ id: crypto.randomUUID(), tenantId: 't_demo', brandId: 'b_burgers', businessDate: '2026-12-23', state: 'open', openedAt: at(0) });
  const device = { tenantId: 't_demo', brandId: 'b_burgers', status: 'active' as const, lastSeenAt: at(10) };
  await t.db.insert(devices).values([
    { ...device, id: 'k1', kind: 'kiosk', name: 'Kiosk 1' },
    { ...device, id: 'd1', kind: 'kds', name: 'Kitchen' },
  ]);
});

describe('noticing device trouble (#45), on a real local D1', () => {
  it('notes a silent device once, from when it went quiet, and ends it when it is back', async () => {
    expect(await checkDevices(demo, at(11))).toMatchObject({ trading: true, changed: false });
    await seen('d1', 12);
    expect((await checkDevices(demo, at(12))).changed).toBe(true);
    expect((await checkDevices(demo, at(12.5))).changed).toBe(false);
    const [n] = await rows();
    expect(n).toMatchObject({ deviceName: 'Kiosk 1', what: 'Not responding', level: 'bad', startedAt: at(10), endedAt: null });
    expect(n!.detail).toContain('can’t take orders');

    await Promise.all([seen('k1', 14), seen('d1', 14)]);
    await checkDevices(demo, at(14));
    expect(await rows()).toMatchObject([{ endedAt: at(14), endReason: 'fixed', times: 1 }]);
  });

  it('keeps a device that drops in and out on one line, unseen again each time', async () => {
    await checkDevices(demo, at(12));
    await markKitchenSeen(demo, 'b_burgers');
    await Promise.all([seen('k1', 13), seen('d1', 13)]);
    await checkDevices(demo, at(13));
    await seen('d1', 16);
    await checkDevices(demo, at(16));
    expect((await rows()).filter((n) => n.deviceId === 'k1')).toMatchObject([{ endedAt: null, times: 2, kdsSeenAt: null }]);
    // Much later is news again.
    await Promise.all([seen('k1', 17), seen('d1', 17)]);
    await checkDevices(demo, at(17));
    await seen('d1', 40);
    await checkDevices(demo, at(40));
    expect((await rows()).filter((n) => n.deviceId === 'k1')).toHaveLength(2);
  });

  it('one problem turning into another is not a fix', async () => {
    const report = (battery: number): KioskReport => ({ battery, charging: false, view: 'start', connection: null, errors: 0 }) as unknown as KioskReport;
    await t.db.update(devices).set({ info: { report: report(12) } }).where(eq(devices.id, 'k1'));
    await checkDevices(demo, at(10.5));
    await t.db.update(devices).set({ info: { report: report(9) } }).where(eq(devices.id, 'k1'));
    expect((await checkDevices(demo, at(11))).changed).toBe(false);
    await seen('d1', 13);
    await checkDevices(demo, at(13));
    expect((await rows()).map((n) => [n.what, n.endReason]).sort()).toEqual([['Battery 12%', 'changed'], ['Not responding', null]]);
  });

  it('says why it ended when staff took the device offline or removed it', async () => {
    await checkDevices(demo, at(12));
    await t.db.update(devices).set({ status: 'offline' }).where(eq(devices.id, 'k1'));
    await t.db.delete(devices).where(eq(devices.id, 'd1'));
    await checkDevices(demo, at(12.5));
    expect(Object.fromEntries((await rows()).map((n) => [n.deviceId, n.endReason]))).toEqual({ k1: 'off', d1: 'removed' });
  });

  it('gives devices time to be switched on, and ignores a kitchen display not used today', async () => {
    await Promise.all([seen('k1', -600), seen('d1', -600)]);
    expect((await checkDevices(demo, at(2))).changed).toBe(false);
    await checkDevices(demo, at(4));
    expect((await rows()).map((n) => n.deviceId)).toEqual(['k1']);
  });

  it('stops when ordering closes, and says nothing while it is closed', async () => {
    await checkDevices(demo, at(12));
    await t.db.update(tradingSessions).set({ state: 'closed', closedAt: at(13) });
    expect(await checkDevices(demo, at(13))).toMatchObject({ trading: false, changed: true });
    expect((await rows()).every((n) => n.endReason === 'closed')).toBe(true);
    expect(await checkDevices(demo, at(30))).toMatchObject({ trading: false, changed: false });
  });

  it('clears only what is over from the kitchen display, and the admin keeps it all', async () => {
    await checkDevices(demo, at(12));
    await seen('k1', 13);
    await checkDevices(demo, at(13));
    await clearKitchen(demo, 'b_burgers');
    expect((await kitchenAlerts(demo, 'b_burgers', at(0))).map((n) => n.deviceId)).toEqual(['d1']);
    expect(await listNotifications(demo)).toHaveLength(2);
    expect(await listNotifications(demo, 'kiosk')).toHaveLength(1);
  });

  it('counts what one person has not read, and never another business’s', async () => {
    const [user] = await t.db.query.users.findMany({ where: (u, { eq }) => eq(u.tenantId, 't_demo') });
    const me = { ...demo, user: { id: user!.id } as Ctx['user'] };
    await checkDevices(demo, at(12));
    expect(await unreadCount(me)).toBe(2);
    expect(await unreadCount({ ...me, tenantId: 't_other' })).toBe(0);
    await new Promise((r) => setTimeout(r, 5));
    await markRead(me);
    expect(await unreadCount(me)).toBe(0);
  });

  it('forgets them after 30 days', async () => {
    await checkDevices(demo, at(12));
    expect(await purgeOldNotifications(t.db)).toBe(0);
    expect(await purgeOldNotifications(t.db, Date.now() + 31 * 86_400_000)).toBe(2);
  });
});
