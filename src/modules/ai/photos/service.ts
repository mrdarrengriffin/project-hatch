import { and, eq, gt, isNull, lt, ne } from 'drizzle-orm';
import { env } from 'cloudflare:workers';
import { aiGenerations, type AiGenerationStatus } from '~/db/schema';
import type { Ctx } from '~/server/context';
import type { Db } from '~/server/db';
import { AppError, notFound } from '~/server/errors';
import { deleteImages, detectImageType, IMAGE_CONTENT_TYPES, imageUrl, newImageKey, storeImage } from '~/server/media/images';
import { getItem, setItemPhotos } from '~/modules/catalogue/service';
import { checkAiAllowance, aiFeature } from '../service';
import { fetchResultImage, requestCost, runModel } from '../gateway';
import { CHECK_MODEL, imageSize, parseCheck, planFor } from './check';
import { CLOSEUP_PROMPT, studioPrompt } from './prompts';
import { checkInput, checkText, dataUri, editInput, findImage } from './requests';
import { log } from '~/server/log';

/**
 * AI menu photos (issue #11, `docs/ai-photos.md`): check the photo, enhance it with the business's model, then staff
 * use or discard the result. The original is always kept and can be restored.
 */

export const FEATURE = 'menu-photos';

export type EnhanceResult =
  | { refused: string }
  | { id: string; before: string; after: string; prompt: 'studio' | 'closeup'; transparent: boolean };

/** Enhance an item's photo: always the staff's own photo, never an enhanced one. Nothing changes until staff choose. */
export async function enhanceItemPhoto(ctx: Ctx, itemId: string): Promise<EnhanceResult> {
  const model = await aiFeature(ctx, FEATURE);
  if (!model) throw new AppError('AI photos aren’t turned on for this business.', 'forbidden');
  await checkAiAllowance(ctx);
  const item = await getItem(ctx, itemId);
  if (!item) throw notFound('Item');
  const sourceKey = item.originalImageKey ?? item.imageKey;
  const source = sourceKey ? await env.MEDIA.get(sourceKey) : null;
  if (!sourceKey || !source) throw new AppError('Add a photo first, then enhance it.');
  const bytes = new Uint8Array(await source.arrayBuffer());
  const type = detectImageType(bytes);
  if (!type) throw new AppError('This photo can’t be read. Upload it again, then enhance it.');
  const image = dataUri(bytes, IMAGE_CONTENT_TYPES[type]);

  const record = (status: AiGenerationStatus, fields: Partial<typeof aiGenerations.$inferInsert>) =>
    ctx.db
      .insert(aiGenerations)
      .values({ tenantId: ctx.tenantId, feature: FEATURE, model: model.id, subject: 'item', subjectId: item.id, sourceKey, status, ...fields })
      .returning({ id: aiGenerations.id })
      .then(([row]) => row!.id);
  const logIds: string[] = [];

  // A failed check isn't worth stopping for: carry on with the studio prompt and let staff judge the result.
  const check = await runModel(CHECK_MODEL, checkInput(image)).catch(() => null);
  if (check?.logId) logIds.push(check.logId);
  const answer = check ? parseCheck(checkText(check.result)) : null;
  if (check && !answer) log.warn('AI: photo check gave no usable answer', { reply: JSON.stringify(check.result).slice(0, 300) });
  const plan = planFor(imageSize(bytes, type), answer);
  if ('refused' in plan) {
    await record('refused', { message: plan.refused, logIds });
    return { refused: plan.refused };
  }

  const transparent = model.transparent && plan.prompt === 'studio';
  const prompt = plan.prompt === 'studio' ? studioPrompt(transparent) : CLOSEUP_PROMPT;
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
    await record('failed', { prompt: plan.prompt, message: 'The photo service didn’t return a photo.', logIds });
    throw e instanceof AppError ? e : new AppError('The photo couldn’t be enhanced this time. Please try again.');
  }
  const id = await record('ready', { prompt: plan.prompt, resultKey, logIds });
  return { id, before: imageUrl(sourceKey)!, after: imageUrl(resultKey)!, prompt: plan.prompt, transparent };
}

async function readyGeneration(ctx: Ctx, id: string) {
  const gen = await ctx.db.query.aiGenerations.findFirst({
    where: and(eq(aiGenerations.tenantId, ctx.tenantId), eq(aiGenerations.id, id), eq(aiGenerations.status, 'ready')),
  });
  if (!gen) throw new AppError('This result has already been used or discarded. Enhance the photo again.', 'not_found');
  return gen;
}

const decide = (ctx: Ctx, id: string, status: AiGenerationStatus) =>
  ctx.db
    .update(aiGenerations)
    .set({ status, resultKey: null, decidedAt: new Date() })
    .where(and(eq(aiGenerations.tenantId, ctx.tenantId), eq(aiGenerations.id, id)));

/**
 * Staff chose the result. `finished` is it after the browser's finishing (trimmed, centred, cleaned): it becomes the
 * item's photo, and the staff's own photo is kept as the original.
 */
export async function useItemPhoto(ctx: Ctx, generationId: string, finished: File): Promise<{ itemId: string }> {
  const gen = await readyGeneration(ctx, generationId);
  const item = await getItem(ctx, gen.subjectId);
  if (!item) throw notFound('Item');
  const original = item.originalImageKey ?? item.imageKey;
  if (original !== gen.sourceKey) throw new AppError('The photo changed after this was made. Enhance it again.', 'conflict');
  const key = await storeImage(env.MEDIA, ctx.tenantId, finished);
  try {
    await setItemPhotos(ctx, item.id, { imageKey: key, originalImageKey: original });
  } catch (e) {
    await deleteImages(env.MEDIA, [key]);
    throw e;
  }
  await decide(ctx, gen.id, 'used');
  // The enhanced photo it replaces (if one was in use) and the unfinished result.
  await deleteImages(env.MEDIA, [item.originalImageKey ? item.imageKey : null, gen.resultKey]);
  return { itemId: item.id };
}

/** Staff kept their own photo. */
export async function discardItemPhoto(ctx: Ctx, generationId: string): Promise<void> {
  const gen = await readyGeneration(ctx, generationId);
  await decide(ctx, gen.id, 'discarded');
  await deleteImages(env.MEDIA, [gen.resultKey]);
}

/** Back to the staff's own photo; the enhanced one is deleted. */
export async function restoreItemPhoto(ctx: Ctx, itemId: string): Promise<void> {
  const item = await getItem(ctx, itemId);
  if (!item) throw notFound('Item');
  if (!item.originalImageKey) throw new AppError('This item is already showing its original photo.');
  await setItemPhotos(ctx, item.id, { imageKey: item.originalImageKey, originalImageKey: null });
  await deleteImages(env.MEDIA, [item.imageKey]);
}

// ---------- Housekeeping (cron, across businesses) ----------

const HOUR = 60 * 60 * 1000;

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

/** Results nobody chose within a day (the page was closed) are discarded, so R2 doesn't fill with them. */
export async function discardStaleResults(db: Db): Promise<number> {
  const stale = await db
    .select({ id: aiGenerations.id, resultKey: aiGenerations.resultKey })
    .from(aiGenerations)
    .where(and(eq(aiGenerations.status, 'ready'), lt(aiGenerations.createdAt, new Date(Date.now() - 24 * HOUR))))
    .limit(100);
  for (const row of stale) {
    await db.update(aiGenerations).set({ status: 'discarded', resultKey: null, decidedAt: new Date() }).where(eq(aiGenerations.id, row.id));
  }
  await deleteImages(env.MEDIA, stale.map((r) => r.resultKey));
  return stale.length;
}
