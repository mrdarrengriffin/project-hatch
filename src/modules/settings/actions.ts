import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { OWNER_ROLES } from '~/server/actions';
import { AppError } from '~/server/errors';
import { menuWrite } from '~/modules/catalogue/actions';
import { getBrand } from '~/modules/tenancy/service';
import { readSettingsForm } from './form';
import { SETTINGS_GROUPS } from './groups';
import { saveOverrides } from './service';

/**
 * Save one settings group at the account or a brand. Owners only. Settings shape what kiosks show, so screens
 * are told to refresh.
 */
export const settingsActions = {
  save: defineAction({
    accept: 'form',
    input: z.instanceof(FormData),
    handler: menuWrite(OWNER_ROLES, async (form: FormData, ctx) => {
      const group = SETTINGS_GROUPS.find((g) => g.id === form.get('group'));
      if (!group) throw new AppError('Unknown settings.');
      const brandId = String(form.get('brandId') ?? '');
      if (brandId) await getBrand(ctx, brandId);
      const scope = brandId ? 'brand' : 'account';
      try {
        await saveOverrides(ctx, group, scope, brandId || ctx.tenantId, readSettingsForm(group, form, scope === 'account'));
      } catch (e) {
        if (e instanceof z.ZodError) throw new AppError(`Please check the values: ${e.issues.map((i) => i.path.join('.') || i.message).join(', ')}.`);
        throw e;
      }
    }),
  }),
};
