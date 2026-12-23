import { and, eq, gt, inArray, isNotNull, isNull, lt, ne, sql } from 'drizzle-orm';
import { env } from 'cloudflare:workers';
import { aiGenerations, categories, items, type AiGenerationStatus } from '~/db/schema';
import type { Ctx } from '~/server/context';
import type { Db } from '~/server/db';
import { AppError, notFound } from '~/server/errors';
import { deleteImages, detectImageType, IMAGE_CONTENT_TYPES, imageUrl, newImageKey, storeImage } from '~/server/media/images';
import { getItem, setItemPhotos } from '~/modules/catalogue/service';
import { getSettings, saveOverrides } from '~/modules/settings/service';
import { photoSettings } from '~/modules/settings/groups';
import { checkAiAllowance, aiFeature } from '../service';
import { findModel, type AiModel } from '../catalogue';
import { fetchResultImage, requestCost, runModel } from '../gateway';
import { CHECK_MODEL, imageSize, parseCheck, planFor } from './check';
import { CONTAINER_IDS, FRAMING_IDS, LOOK_IDS, lookName, usableLook, type ContainerId, type PhotoLook } from './looks';
import { CLOSEUP_PROMPT, scenePrompt, studioPrompt } from './prompts';
import { answerText } from '../translate/prompt';
import { checkInput, dataUri, editInput, findImage } from './requests';
import { log } from '~/server/log';

/**
 * AI menu photos (issue #11, `docs/ai-photos.md`): check the photo, enhance it with the business's model, then staff
 * switch between it and their own photo, or discard it (D83). Their own is always kept.
 */

export const FEATURE = 'menu-photos';

type Item = typeof items.$inferSelect;
type AiGeneration = typeof aiGenerations.$inferSelect;

/** The dish's AI photo, as pages and the browser get it. One per dish (D83): it's kept until staff discard it. */
export interface AiPhoto {
  id: string;
  url: string;
  /** False until the browser has finished it: it does that as soon as it sees one. */
  finished: boolean;
  /** How to finish it: a cut-out is trimmed and centred, the rest only re-encoded. */
  finish: { studio: boolean; transparent: boolean; noBackground: boolean };
  /** "Oak table, centred"; null on older ones. */
  look: string | null;
  /** What staff should know, e.g. why it isn't framed as asked. */
  notes: string[];
  /** A missing piece was filled in, and nobody has said yet that they compared the two. */
  compare: boolean;
  /** Customers see this one; otherwise they see staff's own photo. */
  onMenu: boolean;
}
export type EnhanceResult = { refused: string } | AiPhoto;

/** Where a dish's AI photo stands, the same on every page and after a refresh. */
export interface AiSlot {
  photo: AiPhoto | null;
  /** One is being made right now. */
  making: boolean;
  /** Why the last try gave no photo. */
  problem: string | null;
}
/** A photo takes up to a minute. One not back after this was cut off, so staff can try again. */
const HOUR = 60 * 60 * 1000;
const MAKING_MS = 3 * 60_000;
const CUT_OFF = 'The photo didn’t come back. Please try again.';

type Dish = Pick<Item, 'id' | 'imageKey' | 'originalImageKey'>;
const ownPhoto = (item: Pick<Dish, 'imageKey' | 'originalImageKey'>) => item.originalImageKey ?? item.imageKey;
/** Photos that are kept: on the menu or not. */
const kept = (ctx: Ctx, itemId?: string) =>
  and(
    eq(aiGenerations.tenantId, ctx.tenantId),
    eq(aiGenerations.feature, FEATURE),
    inArray(aiGenerations.status, ['ready', 'used']),
    isNotNull(aiGenerations.resultKey),
    itemId ? eq(aiGenerations.subjectId, itemId) : undefined,
  );

function aiPhoto(gen: AiGeneration, item: Dish): AiPhoto {
  const studio = gen.prompt === 'studio';
  // Older runs may have a framing that's since been taken away.
  const known = gen.look && gen.framing && LOOK_IDS.includes(gen.look) && FRAMING_IDS.includes(gen.framing);
  return {
    id: gen.id,
    url: imageUrl(gen.resultKey)!,
    finished: gen.finished,
    finish: { studio, transparent: studio && !!findModel('image-edit', gen.model)?.transparent, noBackground: gen.look === 'none' },
    look: known ? lookName({ look: gen.look!, framing: gen.framing! }, gen.prompt !== 'closeup' && gen.container && CONTAINER_IDS.includes(gen.container) ? gen.container : 'same') : null,
    notes: gen.message?.split('\n') ?? [],
    compare: gen.repaired && !gen.decidedAt,
    onMenu: item.imageKey === gen.resultKey,
  };
}

/** The AI photo of each of these dishes that has one. One made from a photo that's since been replaced doesn't count. */
export async function aiPhotosFor(ctx: Ctx, dishes: Dish[]): Promise<Map<string, AiPhoto>> {
  const byId = new Map(dishes.map((d) => [d.id, d]));
  const gens = await ctx.db.select().from(aiGenerations).where(kept(ctx, dishes.length === 1 ? dishes[0]!.id : undefined)).orderBy(aiGenerations.createdAt);
  const out = new Map<string, AiPhoto>();
  for (const g of gens) {
    const dish = byId.get(g.subjectId);
    if (dish && g.sourceKey === ownPhoto(dish)) out.set(dish.id, aiPhoto(g, dish));
  }
  return out;
}

/** The look this business's photos are made in, as its model can make it. */
export async function menuLook(ctx: Ctx, model: AiModel): Promise<PhotoLook> {
  return usableLook(await getSettings(ctx, photoSettings), model);
}

/** Choose the look for the whole menu. Photos already made keep theirs until they're enhanced again. */
export async function saveMenuLook(ctx: Ctx, chosen: PhotoLook): Promise<void> {
  const model = await aiFeature(ctx, FEATURE);
  if (!model) throw new AppError('AI photos aren’t turned on for this business.', 'forbidden');
  await saveOverrides(ctx, photoSettings, 'account', ctx.tenantId, { ...usableLook(chosen, model) });
}

/** What each category's dishes are shown in (D87). Photos already made keep theirs. */
export async function saveCategoryContainers(ctx: Ctx, chosen: { id: string; container: ContainerId }[]): Promise<void> {
  if (!(await aiFeature(ctx, FEATURE))) throw new AppError('AI photos aren’t turned on for this business.', 'forbidden');
  const updates = chosen.map(({ id, container }) =>
    ctx.db.update(categories).set({ photoContainer: container === 'same' ? null : container }).where(and(eq(categories.tenantId, ctx.tenantId), eq(categories.id, id))),
  );
  if (updates.length) await ctx.db.batch(updates as [(typeof updates)[number], ...typeof updates]);
}

/** Its category's choice, or as photographed. */
export async function containerFor(ctx: Ctx, item: Pick<Item, 'categoryId'>): Promise<ContainerId> {
  const cat = item.categoryId ? await ctx.db.query.categories.findFirst({ where: and(eq(categories.tenantId, ctx.tenantId), eq(categories.id, item.categoryId)) }) : null;
  return cat?.photoContainer && CONTAINER_IDS.includes(cat.photoContainer) ? cat.photoContainer : 'same';
}

/** Where each of these dishes stands: its AI photo, one being made, or why the last try failed (for a day). */
export async function aiSlotsFor(ctx: Ctx, dishes: Dish[], now = Date.now()): Promise<Map<string, AiSlot>> {
  const [photos, runs] = await Promise.all([
    aiPhotosFor(ctx, dishes),
    ctx.db
      .select()
      .from(aiGenerations)
      .where(
        and(
          eq(aiGenerations.tenantId, ctx.tenantId),
          eq(aiGenerations.feature, FEATURE),
          gt(aiGenerations.createdAt, new Date(now - 24 * HOUR)),
          dishes.length === 1 ? eq(aiGenerations.subjectId, dishes[0]!.id) : undefined,
        ),
      )
      .orderBy(aiGenerations.createdAt),
  ]);
  const last = new Map(runs.map((r) => [r.subjectId, r]));
  return new Map(
    dishes.map((d): [string, AiSlot] => {
      const photo = photos.get(d.id) ?? null;
      const run = last.get(d.id);
      if (photo || !run || run.sourceKey !== ownPhoto(d)) return [d.id, { photo, making: false, problem: null }];
      const making = run.status === 'making' && now - run.createdAt.getTime() < MAKING_MS;
      const failed = run.status === 'refused' || run.status === 'failed';
      return [d.id, { photo, making, problem: failed ? run.message : run.status === 'making' && !making ? CUT_OFF : null }];
    }),
  );
}

/** One dish's, for a page waiting on a photo it didn't ask for itself. */
export async function aiSlot(ctx: Ctx, itemId: string): Promise<AiSlot> {
  const item = await getItem(ctx, itemId);
  if (!item) throw notFound('Item');
  return (await aiSlotsFor(ctx, [item])).get(item.id)!;
}

/**
 * Enhance an item's photo, in the menu's look or `just` for this dish: always from the staff's own photo, never an
 * enhanced one. It's shown in what its category is served in, unless `servedIn` says otherwise. A dish has one AI photo at a time, so staff discard it before making another. The menu doesn't change.
 */
export async function enhanceItemPhoto(ctx: Ctx, itemId: string, just?: PhotoLook, servedIn?: ContainerId): Promise<EnhanceResult> {
  const model = await aiFeature(ctx, FEATURE);
  if (!model) throw new AppError('AI photos aren’t turned on for this business.', 'forbidden');
  const item = await getItem(ctx, itemId);
  if (!item) throw notFound('Item');
  const slot = (await aiSlotsFor(ctx, [item])).get(item.id)!;
  if (slot.photo) throw new AppError('This dish already has an AI photo. Discard it first to make a new one.', 'conflict');
  if (slot.making) throw new AppError('This dish’s photo is already being made.', 'conflict');
  await checkAiAllowance(ctx);
  const sourceKey = ownPhoto(item);
  const source = sourceKey ? await env.MEDIA.get(sourceKey) : null;
  if (!sourceKey || !source) throw new AppError('Add a photo first, then enhance it.');
  const bytes = new Uint8Array(await source.arrayBuffer());
  const type = detectImageType(bytes);
  if (!type) throw new AppError('This photo can’t be read. Upload it again, then enhance it.');
  const image = dataUri(bytes, IMAGE_CONTENT_TYPES[type]);

  const wanted = just ? usableLook(just, model) : await menuLook(ctx, model);
  const container = servedIn ?? (await containerFor(ctx, item));

  // Noted before anything is paid for, so every page knows it's on its way (and it can't be asked for twice).
  const [run] = await ctx.db
    .insert(aiGenerations)
    .values({ tenantId: ctx.tenantId, feature: FEATURE, model: model.id, subject: 'item', subjectId: item.id, sourceKey, status: 'making', look: wanted.look, framing: wanted.framing, container })
    .returning({ id: aiGenerations.id });
  const id = run!.id;
  const record = (status: AiGenerationStatus, fields: Partial<typeof aiGenerations.$inferInsert>) =>
    ctx.db.update(aiGenerations).set({ status, ...fields }).where(and(eq(aiGenerations.tenantId, ctx.tenantId), eq(aiGenerations.id, id)));
  const logIds: string[] = [];

  // A failed check isn't worth stopping for: carry on as normal and let staff judge the result.
  const check = await runModel(CHECK_MODEL, checkInput(image)).catch(() => null);
  if (check?.logId) logIds.push(check.logId);
  const answer = check ? parseCheck(answerText(check.result)) : null;
  if (check && !answer) log.warn('AI: photo check gave no usable answer', { reply: JSON.stringify(check.result).slice(0, 300) });
  const plan = planFor(imageSize(bytes, type), answer, wanted, container);
  if ('refused' in plan) {
    await record('refused', { message: plan.refused, logIds });
    return { refused: plan.refused };
  }

  const transparent = model.transparent && plan.prompt === 'studio';
  const { framing, faults, notes } = plan;
  const repaired = faults.missing !== null;
  const prompt = plan.prompt === 'closeup' ? CLOSEUP_PROMPT : plan.prompt === 'studio' ? studioPrompt(transparent, container) : scenePrompt({ look: wanted.look, framing }, faults, container);
  let resultKey: string;
  try {
    const run = await runModel(model.gateway, editInput(model, image, prompt, transparent));
    if (run.logId) logIds.push(run.logId);
    const ref = findImage(run.result);
    if (!ref) throw new Error(`no image in the reply: ${JSON.stringify(run.result).slice(0, 300)}`);
    const out = await fetchResultImage(ref);
    const outType = detectImageType(out);
    if (!outType) throw new Error('the reply is not a JPEG, PNG or WebP');
    resultKey = newImageKey(ctx.tenantId, outType);
    await env.MEDIA.put(resultKey, out, { httpMetadata: { contentType: IMAGE_CONTENT_TYPES[outType] } });
  } catch (e) {
    log.error('AI: enhance failed', e, { model: model.id, itemId });
    await record('failed', { prompt: plan.prompt, message: 'The photo couldn’t be enhanced this time. Please try again.', logIds });
    throw e instanceof AppError ? e : new AppError('The photo couldn’t be enhanced this time. Please try again.');
  }
  await record('ready', { prompt: plan.prompt, framing, repaired, resultKey, logIds, message: notes.join('\n') || null });
  const gen = await ctx.db.query.aiGenerations.findFirst({ where: and(kept(ctx, item.id), eq(aiGenerations.id, id)) });
  return aiPhoto(gen!, item);
}

/** The dish and its AI photo, or an error staff can act on. */
async function dishAndPhoto(ctx: Ctx, itemId: string) {
  const item = await getItem(ctx, itemId);
  if (!item) throw notFound('Item');
  const photo = (await aiPhotosFor(ctx, [item])).get(item.id);
  const gen = photo && (await ctx.db.query.aiGenerations.findFirst({ where: and(kept(ctx, item.id), eq(aiGenerations.id, photo.id)) }));
  if (!gen) throw new AppError('This dish’s AI photo is no longer there. Load the page again.', 'not_found');
  return { item, gen };
}

/** Keep the photo as the browser finished it, in place of the model's own. Two pages may both finish it: the first counts. */
export async function finishItemPhoto(ctx: Ctx, itemId: string, generationId: string, finished: File): Promise<AiPhoto> {
  const { item, gen } = await dishAndPhoto(ctx, itemId);
  if (gen.id !== generationId || gen.finished) return aiPhoto(gen, item);
  const key = await storeImage(env.MEDIA, ctx.tenantId, finished);
  const done = await ctx.db
    .update(aiGenerations)
    .set({ resultKey: key, finished: true })
    .where(and(kept(ctx, item.id), eq(aiGenerations.id, gen.id), eq(aiGenerations.finished, false)))
    .returning();
  await deleteImages(env.MEDIA, [done.length ? gen.resultKey : key]);
  return done.length ? aiPhoto(done[0]!, item) : aiPhoto((await dishAndPhoto(ctx, itemId)).gen, item);
}

const mark = (ctx: Ctx, id: string, status: AiGenerationStatus) =>
  ctx.db
    .update(aiGenerations)
    .set({ status, decidedAt: new Date() })
    .where(and(eq(aiGenerations.tenantId, ctx.tenantId), eq(aiGenerations.id, id)));

/** Show customers the AI photo. Staff's own is kept, and they can switch back whenever they like. */
export async function useItemPhoto(ctx: Ctx, itemId: string, compared = false): Promise<void> {
  const { item, gen } = await dishAndPhoto(ctx, itemId);
  if (item.imageKey === gen.resultKey) return;
  if (!gen.finished) throw new AppError('The photo isn’t quite ready. Load the page again.', 'conflict');
  if (gen.repaired && !gen.decidedAt && !compared) throw new AppError('Compare it with your own photo first, then tick the box.');
  await setItemPhotos(ctx, item.id, { imageKey: gen.resultKey, originalImageKey: ownPhoto(item) });
  await mark(ctx, gen.id, 'used');
}

/** Show customers staff's own photo. The AI one is kept. */
export async function restoreItemPhoto(ctx: Ctx, itemId: string): Promise<void> {
  const item = await getItem(ctx, itemId);
  if (!item) throw notFound('Item');
  if (!item.originalImageKey) return;
  const gen = await ctx.db.query.aiGenerations.findFirst({ where: and(kept(ctx, item.id), eq(aiGenerations.resultKey, item.imageKey!)) });
  await setItemPhotos(ctx, item.id, { imageKey: item.originalImageKey, originalImageKey: null });
  if (gen) await mark(ctx, gen.id, 'ready');
}

/** Throw the AI photo away, so another can be made. If it was on the menu, staff's own goes back. */
export async function discardItemPhoto(ctx: Ctx, itemId: string): Promise<void> {
  await restoreItemPhoto(ctx, itemId);
  const gone = await ctx.db.select({ key: aiGenerations.resultKey }).from(aiGenerations).where(kept(ctx, itemId));
  await ctx.db.update(aiGenerations).set({ status: 'discarded', resultKey: null, decidedAt: new Date() }).where(kept(ctx, itemId));
  await deleteImages(env.MEDIA, gone.map((g) => g.key));
}

// ---------- Housekeeping (cron, across businesses) ----------

/** Fill in what each recent run cost, from the gateway's logs (they appear a little after the request). */
export async function fillAiCosts(db: Db): Promise<number> {
  const rows = await db
    .select({ id: aiGenerations.id, logIds: aiGenerations.logIds })
    .from(aiGenerations)
    .where(and(isNull(aiGenerations.costMicros), ne(aiGenerations.logIds, []), gt(aiGenerations.createdAt, new Date(Date.now() - 48 * HOUR))))
    .limit(50);
  let filled = 0;
  for (const row of rows) {
    const costs = await Promise.all(row.logIds.map(requestCost));
    if (costs.some((c) => c === null)) continue;
    await db.update(aiGenerations).set({ costMicros: costs.reduce<number>((a, c) => a + c!, 0) }).where(eq(aiGenerations.id, row.id));
    filled++;
  }
  return filled;
}

/** Runs cut off part way are closed as failed; and AI photos whose dish has a new photo, or none, or is gone: they show food that isn't in use, so they're removed. */
export async function discardStaleResults(db: Db): Promise<number> {
  await db
    .update(aiGenerations)
    .set({ status: 'failed', message: CUT_OFF })
    .where(and(eq(aiGenerations.status, 'making'), lt(aiGenerations.createdAt, new Date(Date.now() - MAKING_MS))));
  const stale = await db
    .select({ id: aiGenerations.id, resultKey: aiGenerations.resultKey })
    .from(aiGenerations)
    .leftJoin(items, and(eq(items.id, aiGenerations.subjectId), eq(items.tenantId, aiGenerations.tenantId)))
    .where(
      and(
        eq(aiGenerations.feature, FEATURE),
        inArray(aiGenerations.status, ['ready', 'used']),
        isNotNull(aiGenerations.resultKey),
        sql`coalesce(${items.originalImageKey}, ${items.imageKey}) is not ${aiGenerations.sourceKey}`,
      ),
    )
    .limit(100);
  for (const row of stale) {
    await db.update(aiGenerations).set({ status: 'discarded', resultKey: null, decidedAt: new Date() }).where(eq(aiGenerations.id, row.id));
  }
  await deleteImages(env.MEDIA, stale.map((r) => r.resultKey));
  return stale.length;
}
