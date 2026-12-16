import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { MANAGER_ROLES, OWNER_ROLES } from '~/server/actions';
import { AppError } from '~/server/errors';
import { menuWrite } from '~/modules/catalogue/actions';
import { currentBrand, updateBrandDetails } from '~/modules/tenancy/service';
import { readSettingsForm } from './form';
import { getOverrides, saveOverrides } from './service';
import { formParts, type SectionPart } from './sections';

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
    handler: menuWrite(OWNER_ROLES, async (input, ctx) => {
      const brand = await currentBrand(ctx);
      await updateBrandDetails(ctx, brand.id, { ...input, vatNumber: input.vatNumber || null });
    }),
  }),
  /**
   * Save one form's settings: a Settings section (or the Stock or Menus page's settings). Only the fields shown
   * are changed; the rest of each group keeps its values. Managers may save the day-to-day sections.
   */
  saveSection: defineAction({
    accept: 'form',
    input: z.instanceof(FormData),
    handler: menuWrite(MANAGER_ROLES, async (form: FormData, ctx) => {
      const found = formParts(String(form.get('section') ?? ''));
      if (!found) throw new AppError('Unknown settings.');
      if (found.access === 'owner' && !OWNER_ROLES.includes(ctx.user!.role)) throw new AppError('Only the owner can change these settings.', 'forbidden');
      const byGroup = new Map<string, { group: SectionPart['group']; keys: string[] }>();
      for (const p of found.parts) {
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
