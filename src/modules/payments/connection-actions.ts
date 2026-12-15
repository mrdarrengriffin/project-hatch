import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { guarded, OWNER_ROLES } from '~/server/actions';
import { chooseLocation, connectSandboxToken, disconnect } from './connections';

const brandId = z.string().min(1);
const environment = z.enum(['production', 'sandbox']);

/** Square connection settings (owners), from Admin → Settings → Square. Connecting itself is a redirect (OAuth). */
export const squareSettingsActions = {
  squareSandboxToken: defineAction({
    input: z.object({ brandId, token: z.string().trim().min(10).max(500) }),
    handler: guarded(OWNER_ROLES, ({ brandId, token }, ctx) => connectSandboxToken(ctx, brandId, token)),
  }),
  squareLocation: defineAction({
    input: z.object({ brandId, environment, locationId: z.string().min(1) }),
    handler: guarded(OWNER_ROLES, ({ brandId, environment, locationId }, ctx) => chooseLocation(ctx, brandId, environment, locationId)),
  }),
  squareDisconnect: defineAction({
    input: z.object({ brandId, environment }),
    handler: guarded(OWNER_ROLES, ({ brandId, environment }, ctx) => disconnect(ctx, brandId, environment)),
  }),
};
