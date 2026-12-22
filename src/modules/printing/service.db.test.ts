import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { startTestDb } from '~/test/d1';
import type { Ctx } from '~/server/context';
import { devices, printJobs, problems } from '~/db/schema';
import { starPrinters } from '~/providers/printers/star';
import { printerHooks } from './service';

let t: Awaited<ReturnType<typeof startTestDb>>;
let demo: Ctx;
beforeAll(async () => {
  t = await startTestDb();
  demo = await t.ctxFor('t_demo');
}, 30_000);
afterAll(() => t?.stop());

const doc = { blocks: [{ type: 'text' as const, text: 'Hello' }] };

describe('the print queue (#51), on a real local D1', () => {
  it('gives up on a job sent too often without a confirmation, reports it, and hands out the next', async () => {
    const [printer] = await t.db
      .insert(devices)
      .values({ tenantId: 't_demo', brandId: 'b_burgers', kind: 'printer', name: 'Test printer', status: 'active', externalId: '00:11:62:00:00:01' })
      .returning();
    const [stuck] = await t.db.insert(printJobs).values({ tenantId: 't_demo', deviceId: printer!.id, kind: 'receipt', document: doc, state: 'sent', attempts: 3 }).returning();
    const [next] = await t.db.insert(printJobs).values({ tenantId: 't_demo', deviceId: printer!.id, kind: 'receipt', document: doc }).returning();
    const hooks = printerHooks(demo, starPrinters);
    const taken = await hooks.takeJob('00:11:62:00:00:01', null);
    expect(taken?.job.id).toBe(next!.id);
    const gaveUp = await t.db.query.printJobs.findFirst({ where: eq(printJobs.id, stuck!.id) });
    expect(gaveUp?.state).toBe('failed');
    const reported = await t.db.select().from(problems).where(and(eq(problems.tenantId, 't_demo'), eq(problems.source, 'printing')));
    expect(reported.some((p) => p.message.includes('without the printer confirming'))).toBe(true);
  });

  it('fails a job that can’t be laid out at once, not after retries', async () => {
    const [printer] = await t.db
      .insert(devices)
      .values({ tenantId: 't_demo', brandId: 'b_burgers', kind: 'printer', name: 'Second printer', status: 'active', externalId: '00:11:62:00:00:02' })
      .returning();
    const [job] = await t.db.insert(printJobs).values({ tenantId: 't_demo', deviceId: printer!.id, kind: 'receipt', document: doc, state: 'sent', attempts: 1 }).returning();
    await printerHooks(demo, starPrinters).dropJob('00:11:62:00:00:02', job!.id, 'Couldn’t be laid out for this printer', new Error('bad'));
    expect((await t.db.query.printJobs.findFirst({ where: eq(printJobs.id, job!.id) }))?.state).toBe('failed');
  });
});
