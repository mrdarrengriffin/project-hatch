import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { guarded, OWNER_ROLES, STAFF_ROLES } from '~/server/actions';
import { clearQueue, removeReceiptLogo, reprintOrder, saveReceiptLogo, setAutoPrint, testPrint } from './service';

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
  setAutoPrint: defineAction({
    input: z.object({ brandId: id, on: z.boolean() }),
    handler: guarded(STAFF_ROLES, ({ brandId, on }, ctx) => setAutoPrint(ctx, brandId, on)),
  }),
  reprint: defineAction({
    input: z.object({ orderId: id }),
    handler: guarded(STAFF_ROLES, ({ orderId }, ctx) => reprintOrder(ctx, orderId)),
  }),
};

const bitmap = z.object({ width: z.number().int(), height: z.number().int(), data: z.string().max(60_000) });

/** Receipt logo, from the admin settings (owners). */
export const receiptLogoActions = {
  saveReceiptLogo: defineAction({
    input: z.object({ brandId: id.nullable(), narrow: bitmap, wide: bitmap }),
    handler: guarded(OWNER_ROLES, ({ brandId, narrow, wide }, ctx) => saveReceiptLogo(ctx, brandId, { narrow, wide })),
  }),
  removeReceiptLogo: defineAction({
    input: z.object({ brandId: id.nullable() }),
    handler: guarded(OWNER_ROLES, ({ brandId }, ctx) => removeReceiptLogo(ctx, brandId)),
  }),
};
