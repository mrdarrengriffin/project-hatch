import { aiGenerations } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { AppError } from '~/server/errors';
import { hasFeature } from '~/modules/features/service';
import { menuTexts, menuWords } from '~/modules/catalogue/translations';
import { LANGUAGES, type Lang } from '~/modules/kiosk/words';
import { checkAiAllowance, aiFeature } from '../service';
import { runModel } from '../gateway';
import { answerText, BATCH, parseSuggestions, translateInput } from './prompt';
import { log } from '~/server/log';

/**
 * AI translation suggestions (#32): the blank wordings of the menu in one language, suggested by the business's
 * translation model. Nothing is saved here: the Translations page fills its empty boxes and the owner saves.
 */
export const FEATURE = 'menu-translations';

/** The language's name for the prompt, in English. */
const LANGUAGE_IN_ENGLISH: Record<Lang, string> = { en: 'English', pl: 'Polish', es: 'Spanish', fr: 'French' };

/** Whether the Translations page offers suggestions: the business has languages and AI, with this feature on. */
export async function canSuggestTranslations(ctx: Ctx): Promise<boolean> {
  return (await hasFeature(ctx, 'languages')) && (await aiFeature(ctx, FEATURE)) !== null;
}

export async function suggestTranslations(ctx: Ctx, lang: Lang): Promise<{ suggestions: Record<string, string>; asked: number }> {
  const model = (await hasFeature(ctx, 'languages')) ? await aiFeature(ctx, FEATURE) : null;
  if (!model) throw new AppError('AI translations aren’t turned on for this business.', 'forbidden');
  if (lang === 'en' || !LANGUAGES[lang]) throw new AppError('Choose one of the kiosk’s other languages.');
  const [groups, words] = await Promise.all([menuTexts(ctx), menuWords(ctx, [lang])]);
  const blank = groups.flatMap((g) => g.texts).filter((t) => !words[lang]?.[t]);
  if (!blank.length) return { suggestions: {}, asked: 0 };
  await checkAiAllowance(ctx);

  const suggestions: Record<string, string> = {};
  const logIds: string[] = [];
  let failed = false;
  for (let i = 0; i < blank.length; i += BATCH) {
    const texts = blank.slice(i, i + BATCH);
    try {
      const run = await runModel(model.gateway, translateInput(model.gateway, LANGUAGE_IN_ENGLISH[lang], texts));
      if (run.logId) logIds.push(run.logId);
      const got = parseSuggestions(answerText(run.result), texts);
      if (!Object.keys(got).length) log.warn('AI: translation gave no usable answer', { model: model.id, reply: JSON.stringify(run.result).slice(0, 300) });
      Object.assign(suggestions, got);
    } catch (e) {
      log.error('AI: translation failed', e, { model: model.id, lang });
      failed = true;
      break;
    }
  }
  const got = Object.keys(suggestions).length;
  // Each run is recorded like a photo's, so the Console's AI usage counts it (D52).
  await ctx.db.insert(aiGenerations).values({
    tenantId: ctx.tenantId,
    feature: FEATURE,
    model: model.id,
    subject: 'menu',
    subjectId: lang,
    status: got ? 'used' : 'failed',
    message: got ? `${got} of ${blank.length} suggested` : 'No suggestions came back.',
    logIds,
  });
  if (!got && failed) throw new AppError('The translations couldn’t be suggested this time. Please try again in a minute.');
  return { suggestions, asked: blank.length };
}
