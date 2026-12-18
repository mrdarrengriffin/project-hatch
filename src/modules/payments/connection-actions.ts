import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { can, guarded } from '~/server/actions';
import { PAYMENT_PROVIDERS } from '~/providers/payments';
import type { ProviderId } from '~/providers/payments/types';
import { chooseLocation, connectSandboxToken, disconnect, useCardProvider } from './connections';

const brandId = z.string().min(1);
const provider = z.enum(Object.keys(PAYMENT_PROVIDERS) as [ProviderId, ...ProviderId[]]);
const environment = z.enum(['production', 'sandbox']);

/** Card providers (owners), from Admin → Settings → Payments (D49). Connecting itself is a redirect (OAuth). */
export const paymentConnectionActions = {
  paymentSandboxToken: defineAction({
    input: z.object({ brandId, provider, token: z.string().trim().min(10).max(500) }),
    handler: guarded(can('owner'), ({ brandId, provider, token }, ctx) => connectSandboxToken(ctx, brandId, provider, token)),
  }),
  paymentLocation: defineAction({
    input: z.object({ brandId, provider, environment, locationId: z.string().min(1) }),
    handler: guarded(can('owner'), ({ brandId, provider, environment, locationId }, ctx) => chooseLocation(ctx, brandId, provider, environment, locationId)),
  }),
  paymentDisconnect: defineAction({
    input: z.object({ brandId, provider, environment }),
    handler: guarded(can('owner'), ({ brandId, provider, environment }, ctx) => disconnect(ctx, brandId, provider, environment)),
  }),
  useCardProvider: defineAction({
    input: z.object({ provider }),
    handler: guarded(can('owner'), ({ provider }, ctx) => useCardProvider(ctx, provider)),
  }),
};
