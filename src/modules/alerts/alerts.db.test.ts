import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { businessFeatures, orderAlerts, orders, orderStatuses, platformSettings, tenants } from '~/db/schema';
import { startTestDb } from '~/test/d1';
import type { Ctx } from '~/server/context';
import { b64url } from '~/server/crypto';
import { alertMessage } from './messages';
import { offersReady, pushKeys, remindAndForget, removeAlert, saveAlert, sendDueReminders, tellMoved, tellReady } from './service';

const MIN = 60_000;
const now = Date.now();
let t: Awaited<ReturnType<typeof startTestDb>>;
let demo: Ctx;
let phone: { p256dh: string; auth: string };
let sent: string[] = [];
let answer = 201;
let n = 0;

beforeAll(async () => {
  t = await startTestDb();
  await t.db.insert(businessFeatures).values({ tenantId: 't_demo', feature: 'notifications' });
  demo = await t.ctxFor('t_demo');
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair;
  phone = { p256dh: b64url(new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer)), auth: b64url(crypto.getRandomValues(new Uint8Array(16))) };
});
afterAll(() => t.stop());
beforeEach(() => {
  sent = [];
  answer = 201;
  vi.stubGlobal('fetch', async (url: string) => (sent.push(url), new Response(null, { status: answer })));
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await t.db.delete(orderAlerts);
});

/** A phone order to collect in `inMinutes`. */
async function order(inMinutes: number | null, over: Partial<typeof orders.$inferInsert> = {}) {
  const id = crypto.randomUUID();
  await t.db.insert(orders).values({ id, tenantId: 't_demo', brandId: 'b_burgers', channel: 'qr', number: ++n, statusId: 's_new', paymentState: 'awaiting_payment', placedAt: new Date(now), collectAt: inMinutes === null ? null : new Date(now + inMinutes * MIN), subtotalPence: 850, totalPence: 850, ...over } as typeof orders.$inferInsert);
  return id;
}
const ask = (orderId: string, before: number | null = 20, name = orderId, ctx = demo) => saveAlert(ctx, { orderId, endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, ...phone, lang: 'fr', before }, 'https://demo.example', now);

describe('order notifications (#59)', () => {
  it('reminds once, when it’s due', async () => {
    const id = await order(60);
    await ask(id);
    expect(await sendDueReminders(t.db, demo, now + 39 * MIN)).toBe(0);
    expect(await sendDueReminders(t.db, demo, now + 40 * MIN)).toBe(1);
    expect(await sendDueReminders(t.db, undefined, now + 41 * MIN)).toBe(0);
    expect(sent).toHaveLength(1);
  });

  it('never reminds about an order that’s cancelled, finished or past', async () => {
    for (const change of [{ paymentState: 'voided' as const }, { statusId: 's_collected' }]) {
      const id = await order(60);
      await ask(id);
      await t.db.update(orders).set(change).where(eq(orders.id, id));
    }
    await ask(await order(60));
    expect(await sendDueReminders(t.db, demo, now + 61 * MIN)).toBe(0);
    await t.db.delete(orderAlerts).where(eq(orderAlerts.orderId, (await t.db.select().from(orderAlerts)).at(-1)!.orderId));
    expect(await sendDueReminders(t.db, demo, now + 45 * MIN)).toBe(0);
  });

  it('says when staff move the order, and reminds again at the new time', async () => {
    const id = await order(60);
    await ask(id);
    await sendDueReminders(t.db, demo, now + 45 * MIN);
    await t.db.update(orders).set({ collectAt: new Date(now + 120 * MIN) }).where(eq(orders.id, id));
    await tellMoved(demo, id, now + 46 * MIN);
    expect(sent).toHaveLength(2);
    expect(await sendDueReminders(t.db, demo, now + 101 * MIN)).toBe(1);
  });

  it('says ready once, and only for a status marked ready', async () => {
    expect(await offersReady(demo)).toBe(false);
    const id = await order(null);
    await expect(ask(id, null)).rejects.toThrow('too late');
    await t.db.insert(orderStatuses).values({ id: 's_r', tenantId: 't_demo', name: 'Ready', sort: 3, ready: true });
    expect(await offersReady(demo)).toBe(true);
    await ask(id, null);
    await tellReady(demo, id, 's_preparing');
    expect(sent).toHaveLength(0);
    await tellReady(demo, id, 's_r');
    await tellReady(demo, id, 's_r');
    expect(sent).toHaveLength(1);
    await t.db.delete(orderStatuses).where(eq(orderStatuses.id, 's_r'));
  });

  it('forgets a phone that turned notifications off, and everyone a day later', async () => {
    const [a, b] = [await order(60), await order(60)];
    await ask(a);
    await ask(b);
    await removeAlert(demo, b, `https://fcm.googleapis.com/fcm/send/${b}`);
    expect(await t.db.$count(orderAlerts)).toBe(1);
    answer = 410;
    await sendDueReminders(t.db, demo, now + 45 * MIN);
    expect(await t.db.$count(orderAlerts)).toBe(0);
    await ask(a);
    await remindAndForget(t.db, now + 24 * 60 * MIN);
    expect(await t.db.$count(orderAlerts)).toBe(1);
    await remindAndForget(t.db, now + 26 * 60 * MIN);
    expect(await t.db.$count(orderAlerts)).toBe(0);
  });

  it('never throws when the phone maker is down', async () => {
    const id = await order(60);
    await ask(id);
    answer = 500;
    await expect(tellMoved(demo, id, now)).resolves.toBeUndefined();
  });

  it('keeps businesses, other addresses and crowds out', async () => {
    const id = await order(60);
    await t.db.insert(tenants).values({ id: 't_alerts', slug: 'alerts-other', name: 'Other' });
    await expect(ask(id, 20, 'x', { ...demo, tenantId: 't_alerts' })).rejects.toThrow();
    await expect(saveAlert(demo, { orderId: id, endpoint: 'https://internal.example/x', ...phone, lang: 'en', before: 20 }, 'https://demo.example', now)).rejects.toThrow('browser');
    for (let i = 0; i < 5; i++) await ask(id, 20, `p${i}`);
    await ask(id, 10, 'p0'); // the same phone changing its mind
    await expect(ask(id, 20, 'p6')).rejects.toThrow('Too many');
  });

  it('does nothing for a business without them, or once they’re taken away', async () => {
    const id = await order(60);
    await ask(id);
    await t.db.delete(businessFeatures).where(eq(businessFeatures.feature, 'notifications'));
    const without = await t.ctxFor('t_demo');
    await tellMoved(without, id, now);
    await sendDueReminders(t.db, undefined, now + 45 * MIN);
    expect(sent).toHaveLength(0);
    expect(await offersReady(without)).toBe(false);
    await expect(ask(await order(60), 20, 'y', without)).rejects.toThrow();
    await t.db.insert(businessFeatures).values({ tenantId: 't_demo', feature: 'notifications' });
  });

  it('keeps one set of keys', async () => {
    await t.db.delete(platformSettings).where(eq(platformSettings.key, 'push.keys'));
    const [a, b] = await Promise.all([pushKeys(t.db), pushKeys(t.db)]);
    expect(a).toEqual(b);
  });

  it('says it in plain words', () => {
    const f = { orderId: 'o1', number: '48', time: '18:10 – 18:25', place: 'Market Square', pay: 'Pay £8.50 at the window' };
    expect(alertMessage('time', f, (s) => s)).toEqual({ title: 'Time to collect your order', body: 'Collect 18:10 – 18:25 · Market Square', url: '/order/o1' });
    expect(alertMessage('ready', f, (s) => s)).toMatchObject({ title: 'Order 48 is ready', body: 'Come to the window. Pay £8.50 at the window' });
  });
});
