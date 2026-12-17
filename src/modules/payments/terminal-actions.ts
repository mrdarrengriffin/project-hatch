import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { guarded, kitchen } from '~/server/actions';
import { addTestTerminal, assignTerminal, checkPairing, setTerminalPaused, startPairing, syncTerminalHealth } from './terminals';

const id = z.string().min(1);

/** Card machines, from Devices on the kitchen display and in the admin (D36, D40): any signed-in staff member. */
export const kdsTerminalActions = {
  pairTerminal: defineAction({
    input: z.object({}),
    handler: guarded(kitchen('devices'), (_input, ctx) => startPairing(ctx)),
  }),
  checkPairing: defineAction({
    input: z.object({ id }),
    handler: guarded(kitchen('devices'), ({ id }, ctx) => checkPairing(ctx, id)),
  }),
  addTestTerminal: defineAction({
    input: z.object({ testDeviceId: id }),
    handler: guarded(kitchen('devices'), ({ testDeviceId }, ctx) => addTestTerminal(ctx, testDeviceId)),
  }),
  assignTerminal: defineAction({
    input: z.object({ id, kioskId: id.nullable() }),
    handler: guarded(kitchen('devices'), ({ id, kioskId }, ctx) => assignTerminal(ctx, id, kioskId)),
  }),
  pauseCard: defineAction({
    input: z.object({ id, paused: z.boolean() }),
    handler: guarded(kitchen('devices'), ({ id, paused }, ctx) => setTerminalPaused(ctx, id, paused)),
  }),
  /** Ask Square now how the card machines are, rather than wait for the next check. */
  checkTerminals: defineAction({
    input: z.object({}),
    handler: guarded(kitchen('devices'), (_input, ctx) => syncTerminalHealth(ctx)),
  }),
};
