import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { can, guarded, kitchen } from '~/server/actions';
import { AppError } from '~/server/errors';
import { loadBrandMenu } from '~/modules/catalogue/menu';
import { SALE_GRACE_MS } from '~/modules/catalogue/sale';
import { MAX_LINE_QUANTITY, priceBasket, PricingError } from '~/modules/catalogue/pricing/price-basket';
import { cancelTerminalPayment, collectPayment, payAtWindow, startTerminalPayment } from '~/modules/payments/service';
import { kioskPayment } from '~/modules/payments/terminals';
import { closeSession, openSession, pauseOrdering, resumeOrdering, sessionForOrder, setBusy } from '~/modules/sessions/service';
import { getSettings } from '~/modules/settings/service';
import { accessSettings, kioskSettings, orderingSettings, paymentSettings, stockSettings } from '~/modules/settings/groups';
import { approverByPin } from '~/modules/staff/service';
import type { Ctx } from '~/server/context';
import { clearSoldOut } from '~/modules/catalogue/service';
import { getBrand } from '~/modules/tenancy/service';
import { DEVICE_COOKIE, deviceByToken, midOrder } from '~/modules/devices/service';
import { compOrder, refundOrder, voidOrder } from './adjustments';
import { advanceStatus, createOrder, getOrder, ordersByIds, removeFromKitchen, setStatus, toggleLineDone, unpaidPhoneOrders } from './service';
import { BUSINESS_UNPAID_LIMIT, PHONE_ORDERS_COOKIE, PHONE_UNPAID_LIMIT, phoneOrdering, readOrderIds, rememberOrder } from './phone';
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
   * the card machine (result by webhook) or at the window (#1: straight to the kitchen, pinned until staff record
   * how it was paid).
   */
  checkout: defineAction({
    input: z.object({
      lines: z.array(basketLine).min(1).max(50),
      tender: z.enum(['card', 'window']).default('card'),
      customerName: z.string().trim().max(40).optional(),
      /** The kiosk is finishing a customer who started before staff paused or closed (D42). */
      finishing: z.boolean().default(false),
    }),
    handler: (input, context) =>
      guarded('public', async (_: typeof input, ctx) => {
      // Only an accepted kiosk can take orders; its brand comes from its device record (D32).
      const device = await deviceByToken(ctx.db, ctx.tenantId, context.cookies.get(DEVICE_COOKIE)?.value);
      if (!device || device.kind !== 'kiosk' || device.status !== 'active' || !device.brandId) throw new AppError('This kiosk is not set up or is offline.', 'forbidden');
      const brand = await getBrand(ctx, device.brandId);
      // Finishing: the kiosk knows it was mid-order when staff paused, or its last report says a customer was ordering
      // (it may not have heard about the pause yet).
      const session = await sessionForOrder(ctx, brand.id, { finishing: input.finishing || midOrder(device.info?.report) });
      const chain = { brandId: brand.id, locationId: session.locationId };
      if (input.tender === 'window') {
        const offer = await kioskPayment(ctx, device.id, await getSettings(ctx, paymentSettings, chain));
        if (!offer.window) throw new AppError('Please pay by card here.', 'forbidden');
      }
      const ordering = await getSettings(ctx, orderingSettings, chain);
      // A sale that ended while the customer ordered is honoured (#19, D61).
      const menu = await loadBrandMenu(ctx, brand.id, ordering.menuId, { saleGraceMs: SALE_GRACE_MS });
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
      if (input.tender === 'window') {
        const placed = await payAtWindow(ctx, order);
        return { orderId: order.id, totalPence: order.totalPence, tender: 'window' as const, number: placed.number, payment: null };
      }
      const payment = await startTerminalPayment(ctx, order);
      // A standalone card machine: the order is already in the kitchen as card due, with its number.
      return { orderId: order.id, totalPence: order.totalPence, tender: 'card' as const, number: payment.number ?? null, payment };
    })(input, context),
  }),

  /**
   * Phone checkout (#29, D64): a customer who scanned the QR poster. Priced on the server like the kiosk; the order goes
   * to the kitchen as due, to be paid at the window (online paying comes with a provider, #24). Limits: unpaid phone
   * orders per trading session, and per phone (its cookie).
   */
  phoneCheckout: defineAction({
    input: z.object({
      lines: z.array(basketLine).min(1).max(50),
      customerName: z.string().trim().min(1, 'Add your name, so we can call you.').max(40),
    }),
    handler: (input, context) =>
      guarded('public', async (_: typeof input, ctx) => {
        const phone = await phoneOrdering(ctx);
        if (phone.closed || !phone.state.session) throw new AppError(phone.message, 'conflict');
        const { brand, state } = phone;
        const session = state.session!;
        const mine = readOrderIds(context.cookies.get(PHONE_ORDERS_COOKIE)?.value);
        const [unpaidHere, unpaidAll] = await Promise.all([ordersByIds(ctx, mine), unpaidPhoneOrders(ctx, session.id)]);
        if (unpaidHere.filter((o) => o.paymentState === 'awaiting_payment').length >= PHONE_UNPAID_LIMIT)
          throw new AppError('Please pay for your last order at the window before ordering again.', 'conflict');
        if (unpaidAll >= BUSINESS_UNPAID_LIMIT) throw new AppError('We’re very busy. Please order at the hatch.', 'conflict');
        const ordering = await getSettings(ctx, orderingSettings, { brandId: brand.id, locationId: session.locationId ?? undefined });
        const menu = await loadBrandMenu(ctx, brand.id, ordering.menuId, { saleGraceMs: SALE_GRACE_MS });
        let basket;
        try {
          basket = priceBasket(input.lines, menu.catalog, { vatRegistered: !!brand.vatNumber, stock: menu.stock });
        } catch (e) {
          if (e instanceof PricingError) throw new AppError(e.message);
          throw e;
        }
        const order = await createOrder(ctx, { brandId: brand.id, session, channel: 'qr', customerName: input.customerName, basket });
        const placed = await payAtWindow(ctx, order);
        context.cookies.set(PHONE_ORDERS_COOKIE, JSON.stringify(rememberOrder(context.cookies.get(PHONE_ORDERS_COOKIE)?.value, order.id)), {
          path: '/',
          httpOnly: true,
          sameSite: 'lax',
          secure: context.url.protocol === 'https:',
          maxAge: 60 * 60 * 16,
        });
        return { orderId: order.id, number: placed.number };
      })(input, context),
  }),
};

/** Kitchen display actions: the paired KDS (D43), or a manager in the admin. */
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

const KDS_RULE = { cancel: 'kdsCancel', refund: 'kdsRefund', comp: 'kdsComp' } as const;
const KDS_WORD = { cancel: 'cancel orders', refund: 'refund orders', comp: 'give orders free' } as const;

/**
 * On the KDS, cancel, refund and free follow the business's rules (Staff and access, D43); a refund may need an owner's
 * or manager's PIN, and is then recorded as theirs. People in the admin are checked by their permission instead.
 */
async function kdsMay(ctx: Ctx, what: keyof typeof KDS_RULE, pin?: string): Promise<Ctx> {
  // From the KDS (its cookie), its rules apply even if someone is also signed in on that tablet.
  if (!ctx.device) return ctx;
  const rules = await getSettings(ctx, accessSettings);
  if (!rules[KDS_RULE[what]]) throw new AppError(`The kitchen display can’t ${KDS_WORD[what]}. Do it in the admin, or change this in Staff and access.`, 'forbidden');
  if (what !== 'refund' || !rules.kdsRefundPin) return ctx;
  const approver = await approverByPin(ctx, ctx.device, pin);
  return { ...ctx, user: { id: approver.id, name: approver.name, email: approver.email, role: approver.role, tenantId: approver.tenantId, can: [] } };
}

export const kdsActions = {
  removeFromKitchen: defineAction({
    input: z.object({ orderId: z.string().min(1) }),
    handler: guarded(kitchen('orders'), ({ orderId }, ctx) => removeFromKitchen(ctx, orderId)),
  }),
  /** Tap on a ticket: move the order to its next status. */
  advance: defineAction({
    input: z.object({ orderId: id }),
    handler: guarded(kitchen('orders'), async ({ orderId }, ctx) => {
      const order = await advanceStatus(ctx, orderId);
      return { orderId: order.id, statusId: order.statusId };
    }),
  }),
  setStatus: defineAction({
    input: z.object({ orderId: id, statusId: id }),
    handler: guarded(kitchen('orders'), ({ orderId, statusId }, ctx) => setStatus(ctx, orderId, statusId)),
  }),
  toggleLine: defineAction({
    input: z.object({ lineId: id }),
    handler: guarded(kitchen('orders'), ({ lineId }, ctx) => toggleLineDone(ctx, lineId)),
  }),
  /** Paid at the window (cash, or a card on another device), cash taken, or a standalone card machine's card paid. */
  collectPayment: defineAction({
    input: z.object({ orderId: id, tender: z.enum(['cash', 'card_elsewhere']).optional(), reference: z.string().trim().max(40).optional() }),
    handler: guarded(kitchen('orders'), ({ orderId, tender, reference }, ctx) => collectPayment(ctx, orderId, tender && { tender, reference })),
  }),
  void: defineAction({
    input: adjustment,
    handler: guarded(kitchen('refunds'), async (input, ctx) => voidOrder(await kdsMay(ctx, 'cancel'), input)),
  }),
  comp: defineAction({
    input: adjustment,
    handler: guarded(kitchen('refunds'), async (input, ctx) => compOrder(await kdsMay(ctx, 'comp'), input)),
  }),
  /** Money back for the whole order (staff meals: cash orders refunded with "Staff meal"). */
  refund: defineAction({
    input: adjustment.extend({ pin: z.string().regex(/^\d{4,6}$/).optional() }),
    handler: guarded(kitchen('refunds'), async ({ pin, ...input }, ctx) => refundOrder(await kdsMay(ctx, 'refund', pin), input)),
  }),

  openOrdering: defineAction({
    input: z.object({ brandId: id, locationId: z.string().nullable(), floatPence: z.number().int().min(0).max(1_000_000).default(0) }),
    handler: guarded(kitchen('orders'), async ({ brandId, locationId, floatPence }, ctx) => {
      await getBrand(ctx, brandId);
      await openSession(ctx, brandId, locationId, false, floatPence);
    }),
  }),
  pauseOrdering: defineAction({
    input: z.object({ brandId: id, minutes: z.number().int().min(1).max(240).nullable() }),
    handler: guarded(kitchen('orders'), async ({ brandId, minutes }, ctx) => {
      await getBrand(ctx, brandId);
      await pauseOrdering(ctx, brandId, minutes);
    }),
  }),
  resumeOrdering: defineAction({
    input: z.object({ brandId: id }),
    handler: guarded(kitchen('orders'), async ({ brandId }, ctx) => {
      await getBrand(ctx, brandId);
      await resumeOrdering(ctx, brandId);
    }),
  }),
  closeOrdering: defineAction({
    input: z.object({ brandId: id, countedCashPence: z.number().int().min(0).nullable().default(null) }),
    handler: guarded(kitchen('orders'), async ({ brandId, countedCashPence }, ctx) => closeOrdering(ctx, brandId, countedCashPence)),
  }),
  /** The busy switch (#8): the busy message on the kiosk, on or off. */
  setBusy: defineAction({
    input: z.object({ brandId: id, busy: z.boolean() }),
    handler: guarded(kitchen('orders'), async ({ brandId, busy }, ctx) => {
      await getBrand(ctx, brandId);
      await setBusy(ctx, brandId, busy);
    }),
  }),
};

/** Close ordering (KDS or admin): kiosks show closed, and sold-out marks clear if the business wants that. */
async function closeOrdering(ctx: Ctx, brandId: string, countedCashPence: number | null) {
  await getBrand(ctx, brandId);
  const session = await closeSession(ctx, brandId, countedCashPence);
  const { clearSoldOutAtClose } = await getSettings(ctx, stockSettings, { brandId, locationId: session.locationId });
  if (clearSoldOutAtClose) await clearSoldOut(ctx, brandId);
  return { sessionId: session.id };
}

/** Today's pause, resume, close and busy (#8): owners and anyone who may change settings; the same rules as the KDS. */
const brandForm = z.object({ brandId: id });
const runsTheTruck = can('settings');

/** Back-office order actions: managers and owners. */
export const adminOrderActions = {
  pauseOrdering: defineAction({
    accept: 'form',
    // Minutes, or 0 for until resumed.
    input: brandForm.extend({ minutes: z.coerce.number().int().min(0).max(240) }),
    handler: guarded(runsTheTruck, async ({ brandId, minutes }, ctx) => {
      await getBrand(ctx, brandId);
      await pauseOrdering(ctx, brandId, minutes || null);
    }),
  }),
  resumeOrdering: defineAction({
    accept: 'form',
    input: brandForm,
    handler: guarded(runsTheTruck, async ({ brandId }, ctx) => {
      await getBrand(ctx, brandId);
      await resumeOrdering(ctx, brandId);
    }),
  }),
  closeOrdering: defineAction({
    accept: 'form',
    input: brandForm,
    // Cash counted is entered at the truck (the KDS or the end-of-day report), not from afar.
    handler: guarded(runsTheTruck, async ({ brandId }, ctx) => closeOrdering(ctx, brandId, null)),
  }),
  setBusy: defineAction({
    accept: 'form',
    input: brandForm.extend({ busy: z.enum(['on', 'off']) }),
    handler: guarded(runsTheTruck, async ({ brandId, busy }, ctx) => {
      await getBrand(ctx, brandId);
      await setBusy(ctx, brandId, busy === 'on');
    }),
  }),
  setStatus: defineAction({
    accept: 'form',
    input: z.object({ orderId: id, statusId: id }),
    handler: guarded(can('orders'), ({ orderId, statusId }, ctx) => setStatus(ctx, orderId, statusId)),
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
    handler: guarded(can('refunds'), ({ amount, ...input }, ctx) => refundOrder(ctx, { ...input, amountPence: amount })),
  }),
  void: defineAction({
    accept: 'form',
    input: z.object({ orderId: id, reasonId: id, restock: z.preprocess((v) => v === 'on' || v === true, z.boolean()), note: z.string().trim().max(200).optional() }),
    handler: guarded(can('refunds'), (input, ctx) => voidOrder(ctx, input)),
  }),
  comp: defineAction({
    accept: 'form',
    input: z.object({ orderId: id, reasonId: id, note: z.string().trim().max(200).optional() }),
    handler: guarded(can('refunds'), (input, ctx) => compOrder(ctx, input)),
  }),
  collectPayment: defineAction({
    accept: 'form',
    input: z.object({ orderId: id, tender: z.enum(['cash', 'card_elsewhere']).optional(), reference: z.string().trim().max(40).optional() }),
    handler: guarded(can('orders'), ({ orderId, tender, reference }, ctx) => collectPayment(ctx, orderId, tender && { tender, reference })),
  }),
};

/** The order status list: owners, from Settings. */
export const statusActions = {
  saveStatus: defineAction({
    accept: 'form',
    input: statusInput,
    handler: guarded(can('settings'), async (input, ctx) => ({ id: await saveStatus(ctx, input) })),
  }),
  moveStatus: defineAction({
    accept: 'form',
    input: z.object({ id, direction: z.enum(['up', 'down']) }),
    handler: guarded(can('settings'), ({ id, direction }, ctx) => moveStatus(ctx, id, direction)),
  }),
  deleteStatus: defineAction({
    accept: 'form',
    input: z.object({ id }),
    handler: guarded(can('settings'), ({ id }, ctx) => deleteStatus(ctx, id)),
  }),
};
