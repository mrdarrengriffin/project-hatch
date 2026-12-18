import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { can, guarded } from '~/server/actions';
import { chooseLocation, connectSandboxToken, disconnect } from './connections';

const brandId = z.string().min(1);
const environment = z.enum(['production', 'sandbox']);

/** Square connection settings (owners), from Admin → Settings → Square. Connecting itself is a redirect (OAuth). */
export const squareSettingsActions = {
  squareSandboxToken: defineAction({
    input: z.object({ brandId, token: z.string().trim().min(10).max(500) }),
    handler: guarded(can('owner'), ({ brandId, token }, ctx) => connectSandboxToken(ctx, brandId, 'square', token)),
  }),
  squareLocation: defineAction({
    input: z.object({ brandId, environment, locationId: z.string().min(1) }),
    handler: guarded(can('owner'), ({ brandId, environment, locationId }, ctx) => chooseLocation(ctx, brandId, environment, locationId)),
  }),
  squareDisconnect: defineAction({
    input: z.object({ brandId, environment }),
    handler: guarded(can('owner'), ({ brandId, environment }, ctx) => disconnect(ctx, brandId, environment)),
  }),
};
