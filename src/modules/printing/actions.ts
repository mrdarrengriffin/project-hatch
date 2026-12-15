import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { guarded, STAFF_ROLES } from '~/server/actions';
import { clearQueue, reprintOrder, testPrint } from './service';

const id = z.string().min(1);

/** Printing from the KDS: any signed-in staff member. */
export const kdsPrintActions = {
  testPrint: defineAction({
    input: z.object({ id }),
    handler: guarded(STAFF_ROLES, ({ id }, ctx) => testPrint(ctx, id)),
  }),
  clearPrintQueue: defineAction({
    input: z.object({ id }),
    handler: guarded(STAFF_ROLES, ({ id }, ctx) => clearQueue(ctx, id)),
  }),
  reprint: defineAction({
    input: z.object({ orderId: id }),
    handler: guarded(STAFF_ROLES, ({ orderId }, ctx) => reprintOrder(ctx, orderId)),
  }),
};
