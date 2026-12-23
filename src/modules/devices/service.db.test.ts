import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { like } from 'drizzle-orm';
import { loginFailures } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { startTestDb } from '~/test/d1';
import { MAX_WRONG_CODES, pairWithCode, startDevicePairing } from './service';

let t: Awaited<ReturnType<typeof startTestDb>>;
let demo: Ctx;
beforeAll(async () => {
  t = await startTestDb();
  demo = await t.ctxFor('t_demo');
}, 30_000);
afterAll(() => t?.stop());

const said = (p: Promise<unknown>) => p.then(() => 'paired', (e: Error) => e.message);

describe('pairing codes (D43, D75), on a real local D1', () => {
  it('does not count guesses while no code is open', async () => {
    for (let i = 0; i < MAX_WRONG_CODES + 5; i++) expect(await said(pairWithCode(demo, '000000', '203.0.113.1'))).toMatch(/didn’t work/);
    expect(await t.db.select().from(loginFailures).where(like(loginFailures.subject, 'pair%'))).toEqual([]);
  });

  it('refuses one address after too many, even all at once, and lets staff pair', async () => {
    const kiosk = await startDevicePairing(demo, 'kiosk', 'b_burgers');
    const wrong = kiosk.pairingCode === '111111' ? '222222' : '111111';
    const answers = await Promise.all(Array.from({ length: 25 }, () => said(pairWithCode(demo, wrong, '203.0.113.2'))));
    expect(answers.filter((a) => /didn’t work/.test(a)).length).toBeLessThanOrEqual(MAX_WRONG_CODES);
    expect(await said(pairWithCode(demo, kiosk.pairingCode!, '203.0.113.2'))).toMatch(/Too many/);
    expect(await said(pairWithCode(demo, kiosk.pairingCode!, '203.0.113.3'))).toBe('paired');
  });
});
