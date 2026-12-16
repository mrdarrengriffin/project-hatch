import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { guarded, MANAGER_ROLES, OWNER_ROLES, STAFF_ROLES } from '~/server/actions';
import { AppError } from '~/server/errors';
import { loadBrandMenu } from '~/modules/catalogue/menu';
import { MAX_LINE_QUANTITY, priceBasket, PricingError } from '~/modules/catalogue/pricing/price-basket';
import { cancelTerminalPayment, collectCash, payByCash, startTerminalPayment } from '~/modules/payments/service';
import { closeSession, openSession, pauseOrdering, resumeOrdering, sessionForOrder } from '~/modules/sessions/service';
import { getSettings } from '~/modules/settings/service';
import { kioskSettings, orderingSettings, paymentSettings, stockSettings } from '~/modules/settings/groups';
import { clearSoldOut } from '~/modules/catalogue/service';
import { getBrand } from '~/modules/tenancy/service';
import { DEVICE_COOKIE, deviceByToken, midOrder } from '~/modules/devices/service';
import { compOrder, refundOrder, voidOrder } from './adjustments';
import { advanceStatus, createOrder, getOrder, removeFromKitchen, setStatus, toggleLineDone } from './service';
import { statusInput } from './inputs';
import { deleteStatus, moveStatus, saveStatus } from './statuses';

const basketLine = z.object({
  variationId: z.string().min(1),
  quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
  modifierIds: z.array(z.string()).max(40),
});

const id = z.string().min(1);
const adjustment = z.object({
  orderId: id,
  reasonId: id,
  note: z.string().trim().max(200).optional(),
  restock: z.boolean().optional(),
});

export const orderActions = {
  /**
   * Kiosk checkout: price on the server against the brand's menu, save the order, then take payment: card on
   * the terminal (result by webhook) or cash (straight to the kitchen, pinned until collected).
   */
  checkout: defineAction({
    input: z.object({
      lines: z.array(basketLine).min(1).max(50),
      tender: z.enum(['card', 'cash']).default('card'),
      customerName: z.string().trim().max(40).optional(),
      /** The kiosk is finishing a customer who started before staff paused or closed (D42). */
      finishing: z.boolean().default(false),
    }),
    handler: (input, context) =>
      guarded('public', async (_: typeof input, ctx) => {
      // Only an accepted kiosk can take orders; its brand comes from its device record (D32).
      const device = await deviceByToken(ctx.db, ctx.tenantId, context.cookies.get(DEVICE_COOKIE)?.value);
      if (!device || device.status !== 'active' || !device.brandId) throw new AppError('This kiosk is not set up or is offline.', 'forbidden');
      const brand = await getBrand(ctx, device.brandId);
      // Finishing: the kiosk knows it was mid-order when staff paused, or its last report says a customer was ordering
      // (it may not have heard about the pause yet).
      const session = await sessionForOrder(ctx, brand.id, { finishing: input.finishing || midOrder(device.info?.report) });
      const chain = { brandId: brand.id, locationId: session.locationId };
      if (input.tender === 'cash') {
        const pay = await getSettings(ctx, paymentSettings, chain);
        if (!pay.cashAccepted) throw new AppError('Cash isn’t taken here.', 'forbidden');
      }
      const ordering = await getSettings(ctx, orderingSettings, chain);
      const menu = await loadBrandMenu(ctx, brand.id, ordering.menuId);
      let basket;
      try {
        basket = priceBasket(input.lines, menu.catalog, { vatRegistered: !!brand.vatNumber, stock: menu.stock });
      } catch (e) {
        if (e instanceof PricingError) throw new AppError(e.message);
        throw e;
      }
      const order = await createOrder(ctx, {
        brandId: brand.id,
        session,
        channel: 'kiosk',
        deviceId: device.id,
        customerName: input.customerName,
        basket,
      });
      if (input.tender === 'cash') {
        const placed = await payByCash(ctx, order);
        return { orderId: order.id, totalPence: order.totalPence, tender: 'cash' as const, number: placed.number, payment: null };
      }
      const payment = await startTerminalPayment(ctx, order);
      return { orderId: order.id, totalPence: order.totalPence, tender: 'card' as const, number: null, payment };
    })(input, context),
  }),
};

/** Kitchen display actions: any signed-in staff member. */
/** The kiosk's Cancel while the customer is at the card machine: cancels on the Terminal (its own orders only). */
export const kioskPaymentActions = {
  cancelCardPayment: defineAction({
  input: z.object({ orderId: z.string().min(1) }),
  handler: (input, context) =>
    guarded('public', async ({ orderId }: typeof input, ctx) => {
      const device = await deviceByToken(ctx.db, ctx.tenantId, context.cookies.get(DEVICE_COOKIE)?.value);
      const order = await getOrder(ctx, orderId);
      if (!device || !order || order.deviceId !== device.id) throw new AppError('Not this kiosk’s order.', 'forbidden');
      await cancelTerminalPayment(ctx, orderId);
    })(input, context),
  }),
};

export const kdsActions = {
  removeFromKitchen: defineAction({
    input: z.object({ orderId: z.string().min(1) }),
    handler: guarded(STAFF_ROLES, ({ orderId }, ctx) => removeFromKitchen(ctx, orderId)),
  }),
  /** Tap on a ticket: move the order to its next status. */
  advance: defineAction({
    input: z.object({ orderId: id }),
    handler: guarded(STAFF_ROLES, async ({ orderId }, ctx) => {
      const order = await advanceStatus(ctx, orderId);
      return { orderId: order.id, statusId: order.statusId };
    }),
  }),
  setStatus: defineAction({
    input: z.object({ orderId: id, statusId: id }),
    handler: guarded(STAFF_ROLES, ({ orderId, statusId }, ctx) => setStatus(ctx, orderId, statusId)),
  }),
  toggleLine: defineAction({
    input: z.object({ lineId: id }),
    handler: guarded(STAFF_ROLES, ({ lineId }, ctx) => toggleLineDone(ctx, lineId)),
  }),
  collectCash: defineAction({
    input: z.object({ orderId: id }),
    handler: guarded(STAFF_ROLES, ({ orderId }, ctx) => collectCash(ctx, orderId)),
  }),
  void: defineAction({
    input: adjustment,
    handler: guarded(STAFF_ROLES, (input, ctx) => voidOrder(ctx, input)),
  }),
  comp: defineAction({
    input: adjustment,
    handler: guarded(STAFF_ROLES, (input, ctx) => compOrder(ctx, input)),
  }),
  /** Money back for the whole order (staff meals: cash orders refunded with "Staff meal"). */
  refund: defineAction({
    input: adjustment,
    handler: guarded(STAFF_ROLES, (input, ctx) => refundOrder(ctx, input)),
  }),

  openOrdering: defineAction({
    input: z.object({ brandId: id, locationId: z.string().nullable(), floatPence: z.number().int().min(0).max(1_000_000).default(0) }),
    handler: guarded(STAFF_ROLES, async ({ brandId, locationId, floatPence }, ctx) => {
      await getBrand(ctx, brandId);
      await openSession(ctx, brandId, locationId, false, floatPence);
    }),
  }),
  pauseOrdering: defineAction({
    input: z.object({ brandId: id, minutes: z.number().int().min(1).max(240).nullable() }),
    handler: guarded(STAFF_ROLES, async ({ brandId, minutes }, ctx) => {
      await getBrand(ctx, brandId);
      await pauseOrdering(ctx, brandId, minutes);
    }),
  }),
  resumeOrdering: defineAction({
    input: z.object({ brandId: id }),
    handler: guarded(STAFF_ROLES, async ({ brandId }, ctx) => {
      await getBrand(ctx, brandId);
      await resumeOrdering(ctx, brandId);
    }),
  }),
  closeOrdering: defineAction({
    input: z.object({ brandId: id, countedCashPence: z.number().int().min(0).nullable().default(null) }),
    handler: guarded(STAFF_ROLES, async ({ brandId, countedCashPence }, ctx) => {
      await getBrand(ctx, brandId);
      const session = await closeSession(ctx, brandId, countedCashPence);
      const { clearSoldOutAtClose } = await getSettings(ctx, stockSettings, { brandId, locationId: session.locationId });
      if (clearSoldOutAtClose) await clearSoldOut(ctx, brandId);
      return { sessionId: session.id };
    }),
  }),
};

/** Back-office order actions: managers and owners. */
export const adminOrderActions = {
  setStatus: defineAction({
    accept: 'form',
    input: z.object({ orderId: id, statusId: id }),
    handler: guarded(MANAGER_ROLES, ({ orderId, statusId }, ctx) => setStatus(ctx, orderId, statusId)),
  }),
  refund: defineAction({
    accept: 'form',
    input: z.object({
      orderId: id,
      reasonId: id,
      amount: z.preprocess((v) => (v === '' || v == null ? undefined : Math.round(Number(v) * 100)), z.number().int().positive().optional()),
      restock: z.preprocess((v) => v === 'on' || v === true, z.boolean()),
      note: z.string().trim().max(200).optional(),
    }),
    handler: guarded(MANAGER_ROLES, ({ amount, ...input }, ctx) => refundOrder(ctx, { ...input, amountPence: amount })),
  }),
  void: defineAction({
    accept: 'form',
    input: z.object({ orderId: id, reasonId: id, restock: z.preprocess((v) => v === 'on' || v === true, z.boolean()), note: z.string().trim().max(200).optional() }),
    handler: guarded(MANAGER_ROLES, (input, ctx) => voidOrder(ctx, input)),
  }),
  comp: defineAction({
    accept: 'form',
    input: z.object({ orderId: id, reasonId: id, note: z.string().trim().max(200).optional() }),
    handler: guarded(MANAGER_ROLES, (input, ctx) => compOrder(ctx, input)),
  }),
  collectCash: defineAction({
    accept: 'form',
    input: z.object({ orderId: id }),
    handler: guarded(MANAGER_ROLES, ({ orderId }, ctx) => collectCash(ctx, orderId)),
  }),
};

/** The order status list: owners, from Settings. */
export const statusActions = {
  saveStatus: defineAction({
    accept: 'form',
    input: statusInput,
    handler: guarded(MANAGER_ROLES, async (input, ctx) => ({ id: await saveStatus(ctx, input) })),
  }),
  moveStatus: defineAction({
    accept: 'form',
    input: z.object({ id, direction: z.enum(['up', 'down']) }),
    handler: guarded(MANAGER_ROLES, ({ id, direction }, ctx) => moveStatus(ctx, id, direction)),
  }),
  deleteStatus: defineAction({
    accept: 'form',
    input: z.object({ id }),
    handler: guarded(MANAGER_ROLES, ({ id }, ctx) => deleteStatus(ctx, id)),
  }),
};
