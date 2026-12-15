import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { guarded, STAFF_ROLES } from '~/server/actions';
import { checkPairing, pairTestDevice, startPairing, unpairTerminal } from './terminals';

const kioskId = z.string().min(1);

/** Pairing card machines from the KDS Devices panel (D36): any signed-in staff member. */
export const kdsTerminalActions = {
  pairTerminal: defineAction({
    input: z.object({ kioskId }),
    handler: guarded(STAFF_ROLES, ({ kioskId }, ctx) => startPairing(ctx, kioskId)),
  }),
  checkPairing: defineAction({
    input: z.object({ kioskId }),
    handler: guarded(STAFF_ROLES, ({ kioskId }, ctx) => checkPairing(ctx, kioskId)),
  }),
  pairTestTerminal: defineAction({
    input: z.object({ kioskId, testDeviceId: z.string().min(1) }),
    handler: guarded(STAFF_ROLES, ({ kioskId, testDeviceId }, ctx) => pairTestDevice(ctx, kioskId, testDeviceId)),
  }),
  unpairTerminal: defineAction({
    input: z.object({ kioskId }),
    handler: guarded(STAFF_ROLES, ({ kioskId }, ctx) => unpairTerminal(ctx, kioskId)),
  }),
};
