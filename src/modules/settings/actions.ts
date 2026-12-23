import { features } from '~/modules/features/service';
import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { can } from '~/server/actions';
import { allows } from '~/modules/staff/permissions';
import { AppError } from '~/server/errors';
import { menuWrite } from '~/modules/catalogue/actions';
import { env } from 'cloudflare:workers';
import { removeReceiptLogo, saveReceiptLogo } from '~/modules/printing/service';
import { currentBrand, setLogo, updateBrandDetails } from '~/modules/tenancy/service';
import { deleteImages, storeImage } from '~/server/media/images';
import { readSettingsForm } from './form';
import { getOverrides, saveOverrides } from './service';
import { formParts, partsWith, type SectionPart } from './sections';

const bitmap = z.object({ width: z.number().int(), height: z.number().int(), data: z.string().max(60_000) });
const printed = z.object({ narrow: bitmap, wide: bitmap });

/** Settings forms. Settings shape what kiosks show, so screens are told to refresh. */
export const settingsActions = {
  /** Business details: the name and what receipts print (owners). */
  saveBusiness: defineAction({
    accept: 'form',
    input: z.object({
      name: z.string().trim().min(1, 'Give your business a name.').max(80),
      receiptHeader: z.string().trim().max(200).default(''),
      receiptFooter: z.string().trim().max(200).default(''),
      vatNumber: z.string().trim().max(20).default(''),
    }),
    handler: menuWrite(can('owner'), async (input, ctx) => {
      const brand = await currentBrand(ctx);
      await updateBrandDetails(ctx, brand.id, { ...input, vatNumber: input.vatNumber || null });
    }),
  }),
  /**
   * The business's logo (D88): the picture screens show (left out when only how it prints changed), and its black and
   * white versions for receipts, both made in the browser.
   */
  saveLogo: defineAction({
    accept: 'form',
    input: z.object({
      image: z.instanceof(File).optional(),
      prints: z.string().max(150_000).transform((s, c) => {
        try {
          return printed.parse(JSON.parse(s));
        } catch {
          c.addIssue({ code: 'custom', message: 'That logo could not be read. Please try another image.' });
          return z.NEVER;
        }
      }),
    }),
    handler: menuWrite(can('owner'), async ({ image, prints }, ctx) => {
      const brand = await currentBrand(ctx);
      const key = image ? await storeImage(env.MEDIA, ctx.tenantId, image) : null;
      try {
        await saveReceiptLogo(ctx, null, prints);
        if (key) await deleteImages(env.MEDIA, [await setLogo(ctx, brand.id, key)]);
      } catch (e) {
        await deleteImages(env.MEDIA, [key]);
        throw e;
      }
    }),
  }),
  removeLogo: defineAction({
    handler: menuWrite(can('owner'), async (_: unknown, ctx) => {
      await removeReceiptLogo(ctx, null);
      await deleteImages(env.MEDIA, [await setLogo(ctx, (await currentBrand(ctx)).id, null)]);
    }),
  }),
  /**
   * Save one form's settings: a Settings section (or the Stock or Menus page's settings). Only the fields shown
   * are changed; the rest of each group keeps its values. Managers may save the day-to-day sections.
   */
  saveSection: defineAction({
    accept: 'form',
    input: z.instanceof(FormData),
    handler: menuWrite(can('signedIn'), async (form: FormData, ctx) => {
      const found = formParts(String(form.get('section') ?? ''));
      if (!found) throw new AppError('Unknown settings.');
      if (!allows(ctx.user, found.need)) throw new AppError(found.need === 'owner' ? 'Only the owner can change these settings.' : 'You don’t have access to change these settings.', 'forbidden');
      const byGroup = new Map<string, { group: SectionPart['group']; keys: string[] }>();
      for (const p of partsWith(found.parts, await features(ctx))) {
        const g = byGroup.get(p.group.id) ?? { group: p.group, keys: [] };
        g.keys.push(...p.keys);
        byGroup.set(p.group.id, g);
      }
      try {
        for (const { group, keys } of byGroup.values()) {
          const current = await getOverrides(ctx, group, 'account', ctx.tenantId);
          await saveOverrides(ctx, group, 'account', ctx.tenantId, { ...current, ...readSettingsForm(group, form, true, keys, `${group.id}.`) });
        }
      } catch (e) {
        if (e instanceof z.ZodError) throw new AppError(`Please check the values: ${e.issues.map((i) => i.path.join('.') || i.message).join(', ')}.`);
        throw e;
      }
    }),
  }),
};
