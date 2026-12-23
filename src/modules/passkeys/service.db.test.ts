import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq, isNull } from 'drizzle-orm';
import { invites, passkeys, users } from '~/db/schema';
import { acceptInvite, newOwnerInvite } from '~/modules/staff/invites';
import { setStaffPassword } from '~/modules/staff/service';
import { authenticate } from '~/server/auth/auth';
import { env } from '~/test/cloudflare-workers';
import { startTestDb } from '~/test/d1';
import { testAuthenticator } from '~/test/passkey';
import { changeOwnPassword, turnOffPassword } from './account';
import { addPasskey, listPasskeys, newChallenge, removePasskey, signInWithPasskey, type Place } from './service';

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
  const kept = new Map<string, string>();
  (env as Record<string, unknown>).SESSION = {
    put: async (k: string, v: string) => void kept.set(k, v),
    get: async (k: string) => (kept.has(k) ? JSON.parse(kept.get(k)!) : null),
    delete: async (k: string) => void kept.delete(k),
  };
}, 30_000);
afterAll(() => t?.stop());

const demo: Place = { url: new URL('https://demo.example.com/passkeys/x'), tenantId: 't_demo' };
const tacos: Place = { url: new URL('https://tacos.example.com/passkeys/x'), tenantId: 't_other' };
const console_: Place = { url: new URL('https://console.example.com/passkeys/x'), tenantId: null };
const said = (p: Promise<unknown>) => p.then(() => 'ok', (e: Error) => e.message);
const person = async (email: string) => (await t.db.query.users.findFirst({ where: eq(users.email, email) }))!;
async function give(place: Place, userId: string) {
  const device = await testAuthenticator(place.url.hostname);
  await addPasskey(t.db, place, userId, { ...(await device.create(await newChallenge(place, userId))), name: 'Test' });
  return device;
}

describe('passkeys (D77), on a real local D1', () => {
  it('signs in its own person, once per challenge, at its own address only', async () => {
    const owner = await person('owner@demo.test');
    const phone = await give(demo, owner.id);
    const answer = await phone.get(await newChallenge(demo, null));
    expect((await signInWithPasskey(t.db, demo, answer)).id).toBe(owner.id);
    expect(await said(signInWithPasskey(t.db, demo, answer))).toMatch(/took too long/);
    // A challenge from another address, or one made for adding, isn't one for signing in here.
    expect(await said(signInWithPasskey(t.db, demo, await phone.get(await newChallenge(tacos, null))))).toMatch(/took too long/);
    expect(await said(signInWithPasskey(t.db, demo, await phone.get(await newChallenge(demo, owner.id))))).toMatch(/took too long/);
    for (const place of [tacos, console_]) {
      const there = await phone.get(await newChallenge(place, null), { origin: place.url.origin, rp: place.url.hostname });
      expect(await said(signInWithPasskey(t.db, place, there))).toMatch(/doesn’t work here/);
    }
  });

  it('never signs a business’s person in to the Console, even with a passkey made there', async () => {
    const staff = await person('staff@demo.test');
    const key = await give(console_, staff.id);
    expect(await said(signInWithPasskey(t.db, console_, await key.get(await newChallenge(console_, null))))).toMatch(/doesn’t work here/);
    const platform = await person('console@demo.test');
    const mine = await give(console_, platform.id);
    expect((await signInWithPasskey(t.db, console_, await mine.get(await newChallenge(console_, null)))).id).toBe(platform.id);
  });

  it('refuses someone stopped from signing in', async () => {
    const staff = await person('staff@demo.test');
    const key = await give(demo, staff.id);
    await t.db.update(users).set({ disabled: true }).where(eq(users.id, staff.id));
    expect(await said(signInWithPasskey(t.db, demo, await key.get(await newChallenge(demo, null))))).toMatch(/doesn’t work here/);
    await t.db.update(users).set({ disabled: false }).where(eq(users.id, staff.id));
  });

  it('turns the password off only with a passkey here, and then keeps the last passkey', async () => {
    const owner = await person('owner@demo.test');
    expect(await said(turnOffPassword(t.db, owner.id, 'elsewhere.example.com'))).toMatch(/Add a passkey first/);
    await turnOffPassword(t.db, owner.id, 'demo.example.com');
    const from = { address: '203.0.113.60' };
    for (const guess of ['demo-password', '', (await person('owner@demo.test')).passwordHash]) expect((await authenticate(t.db, 't_demo', 'owner@demo.test', guess, from)).ok).toBe(false);
    const [only] = await listPasskeys(t.db, owner.id);
    expect(await said(removePasskey(t.db, owner, only!.id, false, 'demo.example.com'))).toMatch(/only way to sign in/);
    expect(await said(changeOwnPassword(t.db, owner.id, '-', 'a-new-password', false))).toMatch(/sign in again/);
    await changeOwnPassword(t.db, owner.id, '-', 'a-new-password', true);
    expect((await authenticate(t.db, 't_demo', 'owner@demo.test', 'a-new-password', from)).ok).toBe(true);
    expect(await said(changeOwnPassword(t.db, owner.id, 'wrong', 'another-password', true))).toMatch(/isn’t your current/);
  });

  it('nobody can remove someone else’s', async () => {
    const [owner, staff] = [await person('owner@demo.test'), await person('staff@demo.test')];
    const [theirs] = await listPasskeys(t.db, owner.id);
    expect(await said(removePasskey(t.db, staff, theirs!.id, true, 'demo.example.com'))).toMatch(/not found/i);
  });

  it('a reset by the owner, or a new invite for a locked-out owner, clears passkeys', async () => {
    const [owner, staff] = [await person('owner@demo.test'), await person('staff@demo.test')];
    const ctx = { ...(await t.ctxFor('t_demo')), user: { id: owner.id } as never };
    await setStaffPassword(ctx, staff.id, 'brand-new-password');
    expect(await listPasskeys(t.db, staff.id)).toEqual([]);
    expect(await said(setStaffPassword(ctx, owner.id, 'brand-new-password'))).toMatch(/Your account/);

    const { row } = await newOwnerInvite('t_demo', { name: owner.name, email: owner.email });
    const [invite] = await t.db.insert(invites).values(row).returning();
    expect((await acceptInvite(t.db, invite!, { name: owner.name, password: 'back-in-again' })).id).toBe(owner.id);
    expect(await t.db.select().from(passkeys).where(eq(passkeys.userId, owner.id))).toEqual([]);
    expect((await person('owner@demo.test')).sessionEpoch).toBeGreaterThan(owner.sessionEpoch);
    expect(await t.db.select().from(invites).where(and(eq(invites.id, invite!.id), isNull(invites.acceptedAt)))).toEqual([]);
  });
});
