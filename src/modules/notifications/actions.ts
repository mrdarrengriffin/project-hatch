import { defineAction } from 'astro:actions';
import { can, guarded, kitchen } from '~/server/actions';
import type { Ctx } from '~/server/context';
import { currentBrand, getBrand } from '~/modules/tenancy/service';
import { clearKitchen, markKitchenSeen, markRead } from './service';

const brandOf = async (ctx: Ctx) => (ctx.device?.brandId ? await getBrand(ctx, ctx.device.brandId) : await currentBrand(ctx)).id;

/** The kitchen display's shade (#45). */
export const kdsNotificationActions = {
  seeAlerts: defineAction({ handler: guarded(kitchen('devices'), async (_: unknown, ctx) => markKitchenSeen(ctx, await brandOf(ctx))) }),
  clearAlerts: defineAction({ handler: guarded(kitchen('devices'), async (_: unknown, ctx) => clearKitchen(ctx, await brandOf(ctx))) }),
};

/** The admin's log. */
export const notificationActions = {
  markRead: defineAction({ accept: 'form', handler: guarded(can('devices'), (_: unknown, ctx) => markRead(ctx)) }),
};
