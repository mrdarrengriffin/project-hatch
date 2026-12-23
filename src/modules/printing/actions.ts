import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { can, guarded, kitchen } from '~/server/actions';
import { changePrinterKey, clearQueue, printerMakes, removeReceiptLogo, reprintOrder, saveReceiptLogo, setAutoPrint, testPrint } from './service';

const id = z.string().min(1);
const nothing = z.object({});

/** Printing from the KDS: any signed-in staff member. */
export const kdsPrintActions = {
  /** Add a printer: each make and its address, sent only when someone asks, as the address is a secret (D75). */
  printerSetup: defineAction({
    input: nothing,
    handler: (input, context) => guarded(kitchen('devices'), (_: typeof input, ctx) => printerMakes(ctx, context.url.origin))(input, context),
  }),
  testPrint: defineAction({
    input: z.object({ id, full: z.boolean().optional() }),
    handler: guarded(kitchen('devices'), ({ id, full }, ctx) => testPrint(ctx, id, full)),
  }),
  clearPrintQueue: defineAction({
    input: z.object({ id }),
    handler: guarded(kitchen('devices'), ({ id }, ctx) => clearQueue(ctx, id)),
  }),
  setAutoPrint: defineAction({
    input: z.object({ brandId: id, on: z.boolean() }),
    handler: guarded(kitchen('orders'), ({ brandId, on }, ctx) => setAutoPrint(ctx, brandId, on)),
  }),
  reprint: defineAction({
    input: z.object({ orderId: id }),
    handler: guarded(kitchen('orders'), ({ orderId }, ctx) => reprintOrder(ctx, orderId)),
  }),
};

const bitmap = z.object({ width: z.number().int(), height: z.number().int(), data: z.string().max(60_000) });

/** In the admin only: a kitchen display can't change where printers call. */
export const printerAddressActions = {
  changePrinterAddress: defineAction({
    input: nothing,
    handler: guarded(can('devices'), (_, ctx) => changePrinterKey(ctx)),
  }),
};

/** Receipt logo, from Settings, Receipts and printing (owners and managers). */
export const receiptLogoActions = {
  saveReceiptLogo: defineAction({
    input: z.object({ brandId: id.nullable(), narrow: bitmap, wide: bitmap }),
    handler: guarded(can('settings'), ({ brandId, narrow, wide }, ctx) => saveReceiptLogo(ctx, brandId, { narrow, wide })),
  }),
  removeReceiptLogo: defineAction({
    input: z.object({ brandId: id.nullable() }),
    handler: guarded(can('settings'), ({ brandId }, ctx) => removeReceiptLogo(ctx, brandId)),
  }),
};
