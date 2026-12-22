import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestDb } from '~/test/d1';
import { authenticatePlatform, MAX_ADDRESS_FAILURES, MAX_FAILURES } from './auth';

let t: Awaited<ReturnType<typeof startTestDb>>;
beforeAll(async () => {
  t = await startTestDb();
}, 30_000);
afterAll(() => t?.stop());

describe('sign-in throttling (#52), on a real local D1', () => {
  it('locks out the address guessing, never the owner signing in from elsewhere', async () => {
    for (let i = 0; i < MAX_FAILURES; i++) await authenticatePlatform(t.db, 'console@demo.test', 'wrong', '203.0.113.9');
    expect(await authenticatePlatform(t.db, 'console@demo.test', 'demo-password', '203.0.113.9')).toEqual({ ok: false, reason: 'locked' });
    expect((await authenticatePlatform(t.db, 'console@demo.test', 'demo-password', '198.51.100.4')).ok).toBe(true);
  });

  it('stops one address trying account after account', async () => {
    for (let i = 0; i < MAX_ADDRESS_FAILURES; i++) await authenticatePlatform(t.db, `nobody${i}@demo.test`, 'wrong', '203.0.113.50');
    expect((await authenticatePlatform(t.db, 'someone-else@demo.test', 'wrong', '203.0.113.50')).ok).toBe(false);
    expect(await authenticatePlatform(t.db, 'console@demo.test', 'demo-password', '203.0.113.50')).toEqual({ ok: false, reason: 'locked' });
  });
});
