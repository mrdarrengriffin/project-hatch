import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { can, guarded } from '~/server/actions';
import { startSession } from '~/server/auth/auth';
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from '~/server/auth/password';
import { getOverrides, saveOverrides } from '~/modules/settings/service';
import { accessSettings } from '~/modules/settings/groups';
import { PERMISSION_KEYS } from './permissions';
import { addStaff, setKdsPin, setStaffDisabled, setStaffPassword, setStaffPin, updateStaff } from './service';

const id = z.string().min(1);
const name = z.string().trim().min(1, 'Enter their name.').max(60);
const role = z.enum(['owner', 'manager', 'staff']);
const password = z
  .string()
  .min(MIN_PASSWORD_LENGTH, `Use at least ${MIN_PASSWORD_LENGTH} characters.`)
  .max(MAX_PASSWORD_LENGTH);
/** A PIN, or nothing to remove it (an empty form field arrives as null). */
const pin = z
  .string()
  .trim()
  .nullable()
  .refine((p) => !p || /^\d{4,6}$/.test(p), 'Use 4 to 6 digits.')
  .transform((p) => p || null);

/** Staff and access (Settings): the owner's alone (D43). */
const OWNER = can('owner');

export const staffActions = {
  addStaff: defineAction({
    accept: 'form',
    input: z.object({ name, email: z.string().trim().max(200).pipe(z.email('Enter an email address.')), role, password }),
    handler: guarded(OWNER, async (input, ctx) => {
      await addStaff(ctx, input);
    }),
  }),
  updateStaff: defineAction({
    accept: 'form',
    input: z.object({ id, name, role }),
    handler: guarded(OWNER, ({ id, ...input }, ctx) => updateStaff(ctx, id, input)),
  }),
  setDisabled: defineAction({
    accept: 'form',
    input: z.object({ id, disabled: z.enum(['true', 'false']).transform((v) => v === 'true') }),
    handler: guarded(OWNER, ({ id, disabled }, ctx) => setStaffDisabled(ctx, id, disabled)),
  }),
  setPassword: defineAction({
    accept: 'form',
    input: z.object({ id, password }),
    handler: (input, context) =>
      guarded(OWNER, async ({ id, password }: typeof input, ctx) => {
        await setStaffPassword(ctx, id, password);
        // Their own password: this session carries on, signed in again with the new epoch (#48).
        if (id === ctx.user?.id) await startSession(context.session, ctx.db, id);
      })(input, context),
  }),
  setPin: defineAction({
    accept: 'form',
    input: z.object({ id, pin }),
    handler: guarded(OWNER, ({ id, pin }, ctx) => setStaffPin(ctx, id, pin)),
  }),
  /** What managers and staff can do: one tick box per permission and role. */
  saveRoles: defineAction({
    accept: 'form',
    input: z.instanceof(FormData),
    handler: guarded(OWNER, async (form: FormData, ctx) => {
      const ticks = (r: 'manager' | 'staff') => Object.fromEntries(PERMISSION_KEYS.map((p) => [p, form.get(`${r}.${p}`) === 'on']));
      const current = await getOverrides(ctx, accessSettings, 'account', ctx.tenantId);
      await saveOverrides(ctx, accessSettings, 'account', ctx.tenantId, { ...current, manager: ticks('manager'), staff: ticks('staff') });
    }),
  }),
  /** What the kitchen display may do with orders. */
  saveKdsRules: defineAction({
    accept: 'form',
    input: z.object({ kdsCancel: z.boolean(), kdsRefund: z.boolean(), kdsComp: z.boolean(), kdsRefundPin: z.boolean() }),
    handler: guarded(OWNER, async (input, ctx) => {
      const current = await getOverrides(ctx, accessSettings, 'account', ctx.tenantId);
      await saveOverrides(ctx, accessSettings, 'account', ctx.tenantId, { ...current, ...input });
    }),
  }),
  setKdsPin: defineAction({
    accept: 'form',
    input: z.object({ pin }),
    handler: guarded(OWNER, ({ pin }, ctx) => setKdsPin(ctx, pin)),
  }),
};
