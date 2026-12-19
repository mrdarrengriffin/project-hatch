import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { guarded, kitchen } from '~/server/actions';
import { addCardMachine, addTestTerminal, assignTerminal, checkPairing, setTerminalPaused, startPairing, syncTerminalHealth } from './terminals';

const id = z.string().min(1);

/** Card machines, from Devices on the kitchen display and in the admin (D36, D40): any signed-in staff member. */
export const kdsTerminalActions = {
  /** `provider`: which connected provider to pair with (default: the one in use for card payments). */
  pairTerminal: defineAction({
    input: z.object({ provider: id.optional() }),
    handler: guarded(kitchen('devices'), ({ provider }, ctx) => startPairing(ctx, provider)),
  }),
  /** A standalone card machine: no pairing, just added. */
  addCardMachine: defineAction({
    input: z.object({ provider: id }),
    handler: guarded(kitchen('devices'), ({ provider }, ctx) => addCardMachine(ctx, provider)),
  }),
  checkPairing: defineAction({
    input: z.object({ id }),
    handler: guarded(kitchen('devices'), ({ id }, ctx) => checkPairing(ctx, id)),
  }),
  addTestTerminal: defineAction({
    input: z.object({ testDeviceId: id, provider: id.optional() }),
    handler: guarded(kitchen('devices'), ({ testDeviceId, provider }, ctx) => addTestTerminal(ctx, testDeviceId, provider)),
  }),
  assignTerminal: defineAction({
    input: z.object({ id, kioskId: id.nullable() }),
    handler: guarded(kitchen('devices'), ({ id, kioskId }, ctx) => assignTerminal(ctx, id, kioskId)),
  }),
  pauseCard: defineAction({
    input: z.object({ id, paused: z.boolean() }),
    handler: guarded(kitchen('devices'), ({ id, paused }, ctx) => setTerminalPaused(ctx, id, paused)),
  }),
  /** Ask the card providers now how their card machines are, rather than wait for the next check. */
  checkTerminals: defineAction({
    input: z.object({}),
    handler: guarded(kitchen('devices'), (_input, ctx) => syncTerminalHealth(ctx)),
  }),
};
