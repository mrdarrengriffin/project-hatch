import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { loginFailures, users } from '~/db/schema';
import { startTestDb } from '~/test/d1';
import { authenticatePlatform, knownBrowserToken, MAX_ACCOUNT_FAILURES, MAX_ADDRESS_FAILURES, MAX_FAILURES } from './auth';

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
}, 30_000);
afterAll(() => t?.stop());

describe('sign-in throttling (#52), on a real local D1', () => {
  it('locks out the address guessing, never the owner signing in from elsewhere', async () => {
    for (let i = 0; i < MAX_FAILURES; i++) await authenticatePlatform(t.db, 'console@demo.test', 'wrong', { address: '203.0.113.9' });
    expect(await authenticatePlatform(t.db, 'console@demo.test', 'demo-password', { address: '203.0.113.9' })).toEqual({ ok: false, reason: 'locked' });
    expect((await authenticatePlatform(t.db, 'console@demo.test', 'demo-password', { address: '198.51.100.4' })).ok).toBe(true);
  });

  it('stops one address trying account after account', async () => {
    for (let i = 0; i < MAX_ADDRESS_FAILURES; i++) await authenticatePlatform(t.db, `nobody${i}@demo.test`, 'wrong', { address: '203.0.113.50' });
    expect((await authenticatePlatform(t.db, 'someone-else@demo.test', 'wrong', { address: '203.0.113.50' })).ok).toBe(false);
    expect(await authenticatePlatform(t.db, 'console@demo.test', 'demo-password', { address: '203.0.113.50' })).toEqual({ ok: false, reason: 'locked' });
  });

  it('counts guesses sent together: none slip past the limit', async () => {
    const results = await Promise.all(Array.from({ length: 30 }, () => authenticatePlatform(t.db, 'console@demo.test', 'wrong', { address: '203.0.113.77' })));
    expect(results.filter((r) => !r.ok && r.reason === 'invalid').length).toBeLessThanOrEqual(MAX_FAILURES);
  });

  it('stops guesses at one account from many addresses, but not its person on a browser they have used', async () => {
    // The guesses themselves, as recorded: checking a hundred passwords would only make the test slow.
    await t.db.insert(loginFailures).values(Array.from({ length: MAX_ACCOUNT_FAILURES - 60 }, () => ({ subject: 'account:platform:console@demo.test', at: new Date() })));
    await t.db.insert(loginFailures).values(Array.from({ length: 40 }, () => ({ subject: 'account:platform:console@demo.test', at: new Date() })));
    await t.db.insert(loginFailures).values(Array.from({ length: 20 }, () => ({ subject: 'account:platform:console@demo.test', at: new Date() })));
    expect(await authenticatePlatform(t.db, 'console@demo.test', 'demo-password', { address: '198.51.100.20' })).toEqual({ ok: false, reason: 'locked' });
    const user = (await t.db.query.users.findFirst({ where: eq(users.email, 'console@demo.test') }))!;
    expect((await authenticatePlatform(t.db, 'console@demo.test', 'demo-password', { address: '198.51.100.20', known: 'made up' })).ok).toBe(false);
    expect((await authenticatePlatform(t.db, 'console@demo.test', 'demo-password', { address: '198.51.100.20', known: await knownBrowserToken(user) })).ok).toBe(true);
  });
});
