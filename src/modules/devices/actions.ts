import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { asAction, can, guarded, kitchen, requireAccess } from '~/server/actions';
import { clientAddress } from '~/server/client-address';
import { ctxFrom } from '~/server/context';
import { currentBrand, getBrand } from '~/modules/tenancy/service';
import { acceptDevice, deviceFor, keepDeviceKey, openScreen, pairWithCode, rejectDevice, removeDevice, renameDevice, setDeviceStatus, startDevicePairing, type PairableKind } from './service';

const name = z.string().trim().min(1, 'Give it a name.').max(40);
const id = z.string().min(1);

/** A new tablet types the code staff opened in the admin or on the KDS (public; D43). */
export const deviceActions = {
  pairWithCode: defineAction({
    accept: 'form',
    input: z.object({ code: z.string().trim().transform((c) => c.replace(/\D/g, '')).pipe(z.string().length(6, 'Enter the 6-digit code.')) }),
    handler: async (input, context) =>
      asAction(async () => {
        const ctx = ctxFrom(context.locals);
        const caller = clientAddress(context.request);
        const { device, token } = await pairWithCode(ctx, input.code, caller);
        const kind = device.kind as PairableKind;
        // It was already one of these: the old one goes. A kiosk that also becomes a kitchen display stays both (D84).
        const before = await deviceFor(ctx.db, ctx.tenantId, context.cookies, kind);
        if (before && before.id !== device.id) await removeDevice(ctx, before.id);
        keepDeviceKey(context.cookies, kind, token);
        return { kind };
      }, context.locals),
  }),
};

/** Managing devices: the paired KDS, or a manager in the admin (D43). */
export const kdsDeviceActions = {
  /** Open the kiosk or kitchen display in this browser, straight from the admin (D84). */
  openScreen: defineAction({
    accept: 'form',
    input: z.object({ kind: z.enum(['kiosk', 'kds']) }),
    handler: async ({ kind }, context) => {
      requireAccess(context.locals, can('devices'));
      return asAction(async () => {
        const ctx = ctxFrom(context.locals);
        const brand = await currentBrand(ctx);
        const { token } = await openScreen(ctx, kind, brand.id, await deviceFor(ctx.db, ctx.tenantId, context.cookies, kind));
        if (token) keepDeviceKey(context.cookies, kind, token);
        return { path: kind === 'kds' ? '/kds' : '/kiosk' };
      }, context.locals);
    },
  }),
  /** Open a code for a new kiosk or KDS to type. */
  startPairing: defineAction({
    input: z.object({ kind: z.enum(['kiosk', 'kds']) }),
    handler: guarded(kitchen('devices'), async ({ kind }, ctx) => {
      const brand = ctx.device?.brandId ? await getBrand(ctx, ctx.device.brandId) : await currentBrand(ctx);
      const d = await startDevicePairing(ctx, kind, brand.id);
      return { id: d.id, code: d.pairingCode };
    }),
  }),
  acceptDevice: defineAction({
    input: z.object({ id, brandId: id }),
    handler: guarded(kitchen('devices'), async ({ id, brandId }, ctx) => {
      await getBrand(ctx, brandId);
      await acceptDevice(ctx, id, brandId);
    }),
  }),
  rejectDevice: defineAction({
    input: z.object({ id }),
    handler: guarded(kitchen('devices'), ({ id }, ctx) => rejectDevice(ctx, id)),
  }),
  removeDevice: defineAction({
    input: z.object({ id }),
    handler: guarded(kitchen('devices'), ({ id }, ctx) => removeDevice(ctx, id)),
  }),
  setDeviceOnline: defineAction({
    input: z.object({ id, online: z.boolean() }),
    handler: guarded(kitchen('devices'), ({ id, online }, ctx) => setDeviceStatus(ctx, id, online ? 'active' : 'offline')),
  }),
  renameDevice: defineAction({
    input: z.object({ id, name }),
    handler: guarded(kitchen('devices'), ({ id, name }, ctx) => renameDevice(ctx, id, name)),
  }),
};
