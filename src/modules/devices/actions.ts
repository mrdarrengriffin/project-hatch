import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { asAction, guarded, STAFF_ROLES } from '~/server/actions';
import { ctxFrom } from '~/server/context';
import { getBrand } from '~/modules/tenancy/service';
import { acceptDevice, DEVICE_COOKIE, deviceByToken, rejectDevice, removeDevice, renameDevice, requestKiosk, setDeviceStatus } from './service';

const name = z.string().trim().min(1, 'Give this kiosk a name.').max(40);
const id = z.string().min(1);
const TEN_YEARS = 10 * 365 * 24 * 3600;

/** A tablet asks to become a kiosk (public: staff accept it on the KDS). */
export const deviceActions = {
  requestKiosk: defineAction({
    accept: 'form',
    input: z.object({ name }),
    handler: async (input, context) =>
      asAction(async () => {
        const ctx = ctxFrom(context.locals);
        // Already set up (or waiting): keep the same device rather than making another. Rejected: staff on the
        // tablet chose to ask again, so that one goes and a new request (new code) is made.
        const existing = await deviceByToken(ctx.db, ctx.tenantId, context.cookies.get(DEVICE_COOKIE)?.value);
        if (existing?.status === 'rejected') await removeDevice(ctx, existing.id);
        else if (existing) return { id: existing.id };
        const { device, token } = await requestKiosk(ctx, input.name);
        context.cookies.set(DEVICE_COOKIE, token, {
          httpOnly: true,
          sameSite: 'lax',
          secure: !import.meta.env.DEV,
          path: '/',
          maxAge: TEN_YEARS,
        });
        return { id: device.id };
      }),
  }),
};

/** Managing kiosks from the KDS: any signed-in staff member, for the KDS's own brand. */
export const kdsDeviceActions = {
  acceptDevice: defineAction({
    input: z.object({ id, brandId: id }),
    handler: guarded(STAFF_ROLES, async ({ id, brandId }, ctx) => {
      await getBrand(ctx, brandId);
      await acceptDevice(ctx, id, brandId);
    }),
  }),
  rejectDevice: defineAction({
    input: z.object({ id }),
    handler: guarded(STAFF_ROLES, ({ id }, ctx) => rejectDevice(ctx, id)),
  }),
  removeDevice: defineAction({
    input: z.object({ id }),
    handler: guarded(STAFF_ROLES, ({ id }, ctx) => removeDevice(ctx, id)),
  }),
  setDeviceOnline: defineAction({
    input: z.object({ id, online: z.boolean() }),
    handler: guarded(STAFF_ROLES, ({ id, online }, ctx) => setDeviceStatus(ctx, id, online ? 'active' : 'offline')),
  }),
  renameDevice: defineAction({
    input: z.object({ id, name }),
    handler: guarded(STAFF_ROLES, ({ id, name }, ctx) => renameDevice(ctx, id, name)),
  }),
};
