import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { startTestDb } from '~/test/d1';
import { env } from '~/test/cloudflare-workers';
import type { Ctx } from '~/server/context';
import { aiGenerations, businessFeatures, categories, items, tenants } from '~/db/schema';
import { aiPhotosFor, aiSlot, discardItemPhoto, discardStaleResults, enhanceItemPhoto, finishItemPhoto, restoreItemPhoto, saveCategoryContainers, useItemPhoto, type AiPhoto } from './service';

let t: Awaited<ReturnType<typeof startTestDb>>;
let demo: Ctx;
const files = new Map<string, Uint8Array>();
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const OWN = 't_demo/11111111-1111-4111-8111-111111111111.jpg';
const check = { food: true, cutOff: false, angle: 'angled', openTop: false, bowl: false, soft: 'no', dark: false, blankWhite: false, damaged: false, damagedWhere: 'none', damagedSure: 0 };
let answer: Record<string, unknown> = check;

beforeAll(async () => {
  t = await startTestDb();
  demo = await t.ctxFor('t_demo');
  env.CLOUDFLARE_ACCOUNT_ID = env.CLOUDFLARE_AI_TOKEN = 'test';
  env.MEDIA = {
    get: async (k: string) => (files.has(k) ? { arrayBuffer: async () => files.get(k)!.slice().buffer } : null),
    put: async (k: string, v: Uint8Array) => void files.set(k, v),
    delete: async (keys: string[]) => keys.forEach((k) => files.delete(k)),
  };
  await t.db.insert(businessFeatures).values({ tenantId: 't_demo', feature: 'ai' }).onConflictDoNothing();
}, 30_000);
afterAll(() => t?.stop());
afterEach(() => void vi.unstubAllGlobals());

beforeEach(async () => {
  answer = check;
  files.clear();
  files.set(OWN, JPG);
  await t.db.delete(aiGenerations);
  await t.db.update(items).set({ imageKey: OWN, originalImageKey: null }).where(eq(items.id, 'i_classic'));
  vi.stubGlobal('fetch', async (_: string, init: { body: string }) => {
    const photo = JSON.parse(init.body).model.startsWith('anthropic/');
    return Response.json({ success: true, result: photo ? { content: [{ type: 'text', text: JSON.stringify(answer) }] } : { image: `data:image/jpeg;base64,${btoa(String.fromCharCode(...JPG))}` } });
  });
});

const dish = async () => (await t.db.query.items.findFirst({ where: eq(items.id, 'i_classic') }))!;
const slot = async () => (await aiPhotosFor(demo, [await dish()])).get('i_classic');
const make = async () => (await enhanceItemPhoto(demo, 'i_classic')) as AiPhoto;
const finish = (p: AiPhoto) => finishItemPhoto(demo, 'i_classic', p.id, new File([JPG], 'photo.jpg', { type: 'image/jpeg' }));

describe('a dish’s AI photo (D83), on a real local D1', () => {
  it('is kept without being chosen, off the menu, and finished once', async () => {
    const made = await make();
    expect(made).toMatchObject({ finished: false, onMenu: false, look: 'White table, centred', notes: [], compare: false });
    expect(await slot()).toMatchObject({ id: made.id });
    await expect(useItemPhoto(demo, 'i_classic')).rejects.toThrow('isn’t quite ready');
    const done = await finish(made);
    expect(done).toMatchObject({ id: made.id, finished: true });
    expect(await finish(made)).toEqual(done);
    expect(files.size).toBe(2); // staff's own and the finished one
    expect((await dish()).imageKey).toBe(OWN);
  });

  it('switches back and forth without losing either', async () => {
    await finish(await make());
    for (let i = 0; i < 2; i++) {
      await useItemPhoto(demo, 'i_classic');
      expect(await slot()).toMatchObject({ onMenu: true });
      expect((await dish()).originalImageKey).toBe(OWN);
      await restoreItemPhoto(demo, 'i_classic');
      expect(await slot()).toMatchObject({ onMenu: false });
      expect(await dish()).toMatchObject({ imageKey: OWN, originalImageKey: null });
    }
    expect(files.size).toBe(2);
  });

  it('makes another only after the first is discarded, which puts staff’s own back', async () => {
    await finish(await make());
    await useItemPhoto(demo, 'i_classic');
    await expect(make()).rejects.toThrow('Discard it first');
    await discardItemPhoto(demo, 'i_classic');
    expect(await slot()).toBeUndefined();
    expect(await dish()).toMatchObject({ imageKey: OWN, originalImageKey: null });
    expect([...files.keys()]).toEqual([OWN]);
    expect((await make()).onMenu).toBe(false);
  });

  it('asks for a repaired photo to be compared, once', async () => {
    answer = { ...check, blankWhite: true, damaged: true, damagedWhere: 'left of the bun', damagedSure: 95 };
    await finish(await make());
    await expect(useItemPhoto(demo, 'i_classic')).rejects.toThrow('Compare it');
    await useItemPhoto(demo, 'i_classic', true);
    await restoreItemPhoto(demo, 'i_classic');
    await useItemPhoto(demo, 'i_classic');
    expect(await slot()).toMatchObject({ onMenu: true, compare: false });
  });

  it('is dropped once the dish has a new photo, but not before', async () => {
    await finish(await make());
    await useItemPhoto(demo, 'i_classic');
    expect(await discardStaleResults(t.db)).toBe(0);
    await t.db.update(items).set({ imageKey: 't_demo/22222222-2222-4222-8222-222222222222.jpg', originalImageKey: null }).where(eq(items.id, 'i_classic'));
    expect(await slot()).toBeUndefined();
    expect(await discardStaleResults(t.db)).toBe(1);
    expect([...files.keys()]).toEqual([OWN]);
  });

  it('shows as being made everywhere until it is back, and can’t be asked for twice', async () => {
    let answerNow = () => {};
    const waiting = new Promise<void>((r) => (answerNow = r));
    const real = globalThis.fetch;
    vi.stubGlobal('fetch', async (...a: Parameters<typeof fetch>) => (await waiting, real(...a)));
    const making = make();
    await vi.waitFor(async () => expect(await aiSlot(demo, 'i_classic')).toEqual({ photo: null, making: true, problem: null }));
    await expect(make()).rejects.toThrow('already being made');
    answerNow();
    const made = await making;
    expect(await aiSlot(demo, 'i_classic')).toEqual({ photo: made, making: false, problem: null });
    expect(await t.db.$count(aiGenerations)).toBe(1);
  });

  it('says why the last try gave nothing, and lets go of one that never came back', async () => {
    answer = { ...check, soft: 'badly' };
    const { refused } = (await enhanceItemPhoto(demo, 'i_classic')) as unknown as { refused: string };
    expect(await aiSlot(demo, 'i_classic')).toEqual({ photo: null, making: false, problem: refused });
    await t.db.update(aiGenerations).set({ status: 'making', createdAt: new Date(Date.now() - 4 * 60_000) });
    expect(await aiSlot(demo, 'i_classic')).toMatchObject({ making: false, problem: expect.stringContaining('try again') });
    await discardStaleResults(t.db);
    expect(await t.db.select().from(aiGenerations)).toMatchObject([{ status: 'failed' }]);
    answer = check;
    expect(await make()).toMatchObject({ onMenu: false });
  });

  it('is only the business’s own', async () => {
    await finish(await make());
    const other = { ...demo, tenantId: 't_other' };
    expect((await aiPhotosFor(other, [await dish()])).size).toBe(0);
    await expect(discardItemPhoto(other, 'i_classic')).rejects.toThrow();
    expect(await slot()).toBeDefined();
  });
});

describe('what the food is served in (D87)', () => {
  it('follows the category, unless the dish says otherwise; only this business’s categories change', async () => {
    const { categoryId } = await dish();
    await saveCategoryContainers(demo, [{ id: categoryId!, container: 'takeaway' }]);
    expect(await make()).toMatchObject({ look: 'White table, centred, in a takeaway box' });
    await discardItemPhoto(demo, 'i_classic');
    expect(await enhanceItemPhoto(demo, 'i_classic', undefined, 'plate')).toMatchObject({ look: 'White table, centred, on a plate' });
    await discardItemPhoto(demo, 'i_classic');
    answer = { ...check, cutOff: true };
    expect(await make()).toMatchObject({ look: 'White table, centred', notes: [expect.stringContaining('in a takeaway box')] });

    await t.db.insert(tenants).values({ id: 't_van', slug: 'van', name: 'Other Truck' });
    await t.db.insert(businessFeatures).values({ tenantId: 't_van', feature: 'ai' }).onConflictDoNothing();
    await saveCategoryContainers(await t.ctxFor('t_van'), [{ id: categoryId!, container: 'foam' }]);
    expect((await t.db.query.categories.findFirst({ where: eq(categories.id, categoryId!) }))!.photoContainer).toBe('takeaway');
    await saveCategoryContainers(demo, [{ id: categoryId!, container: 'same' }]);
    expect((await t.db.query.categories.findFirst({ where: eq(categories.id, categoryId!) }))!.photoContainer).toBeNull();
  });
});
