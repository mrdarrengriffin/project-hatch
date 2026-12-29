import { defineAction } from 'astro:actions';
import { env } from 'cloudflare:workers';
import { z } from 'astro/zod';
import { can, guarded, kitchen } from '~/server/actions';
import { clientAddress } from '~/server/client-address';
import { AppError } from '~/server/errors';
import { loadBrandMenu } from '~/modules/catalogue/menu';
import { SALE_GRACE_MS } from '~/modules/catalogue/sale';
import { MAX_LINE_QUANTITY, priceBasket, PricingError } from '~/modules/catalogue/pricing/price-basket';
import { cancelTerminalPayment, collectPayment, listPayments, payAtWindow, refundableAmount, startTerminalPayment, type TerminalCheckout } from '~/modules/payments/service';
import { kioskPayment } from '~/modules/payments/terminals';
import { closeSession, moveSession, openSession, pauseOrdering, resumeOrdering, sessionForOrder } from '~/modules/sessions/service';
import { dayStartsAt, getOverrides, getSettings, saveOverrides } from '~/modules/settings/service';
import { businessDate } from '~/server/time';
import { accessSettings, orderingSettings, paymentSettings, stockSettings } from '~/modules/settings/groups';
import { approverByPin } from '~/modules/staff/service';
import type { Ctx } from '~/server/context';
import { clearSoldOut } from '~/modules/catalogue/service';
import { getBrand } from '~/modules/tenancy/service';
import { deviceFor, midOrder } from '~/modules/devices/service';
import { pushKeys, removeAlert, saveAlert } from '~/modules/alerts/service';
import { cancelPhoneOrder, compOrder, refundOrder, voidOrder } from './adjustments';
import { advanceStatus, createOrder, dropUnplaced, getOrder, isRepeatCheckout, orderByCheckoutKey, ordersByIds, overPhoneLimit, removeFromKitchen, setStatus, toggleLineDone, unpaidForSlot, unpaidPhoneOrders, type NewOrder, type Order } from './service';
import { BUSINESS_UNPAID_LIMIT, PHONE_ORDERS_COOKIE, PHONE_UNPAID_LIMIT, phoneOrdering, readOrderIds, rememberOrder, tooBigForPhone, phoneNumber, phoneOrdersMaxAge } from './phone';
import { portionsIn } from '~/modules/slots/offer';
import { closeTime, moveOrder, startEarly, stopLater } from '~/modules/slots/kitchen';
import { slotClock } from '~/modules/slots/label';
import { planOrder, queueAt } from '~/modules/slots/plan';
import { bookSlots } from '~/modules/slots/service';
import { statusInput } from './inputs';
import { deleteStatus, moveStatus, saveStatus } from './statuses';

const basketLine = z.object({
  variationId: z.string().min(1),
  quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
  modifierIds: z.array(z.string()).max(40),
});

const id = z.string().min(1);
/** A customer's name as typed, without control characters (it goes on the screen and the receipt; D75). */
const customerName = z.string().transform((s) => s.replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim());
/** A key the kiosk or phone makes for one checkout and repeats only when it got no answer (#47, A8). */
const checkoutKey = z.uuid().optional();

/**
 * Create the order, unless this checkout key already made one: then that order, so a request repeated on weak signal
 * (or two taps arriving together) never makes a second order. `repeat` says which happened.
 */
async function createOnce(ctx: Ctx, input: NewOrder): Promise<{ order: Order; repeat: boolean }> {
  const key = input.checkoutKey;
  const prior = key ? await orderByCheckoutKey(ctx, key) : null;
  if (prior) return { order: prior, repeat: true };
  try {
    return { order: await createOrder(ctx, input), repeat: false };
  } catch (e) {
    const raced = key && isRepeatCheckout(e) ? await orderByCheckoutKey(ctx, key) : null;
    if (raced) return { order: raced, repeat: true };
    throw e;
  }
}

/** A repeated kiosk checkout's answer: what the first request answered, from the order and its card payment. */
async function kioskAnswer(ctx: Ctx, o: Order) {
  const pay = (await listPayments(ctx, o.id)).filter((p) => p.tender === 'card_terminal').at(-1);
  if (!pay) return { orderId: o.id, totalPence: o.totalPence, tender: 'window' as const, number: o.number, payment: null };
  const payment: TerminalCheckout =
    pay.provider === 'simulator'
      ? { mode: 'simulated', paymentId: pay.id, checkoutId: pay.providerCheckoutId ?? '' }
      : pay.providerCheckoutId
        ? { mode: 'provider', paymentId: pay.id, checkoutId: pay.providerCheckoutId }
        : { mode: 'standalone', paymentId: pay.id, checkoutId: '', number: o.number };
  return { orderId: o.id, totalPence: o.totalPence, tender: 'card' as const, number: payment.number ?? null, payment };
}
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
      customerName: customerName.pipe(z.string().max(40)).optional(),
      /** The kiosk is finishing a customer who started before staff paused or closed (D42). */
      finishing: z.boolean().default(false),
      checkoutKey,
    }),
    handler: (input, context) =>
      guarded('public', async (_: typeof input, ctx) => {
      // Only an accepted kiosk can take orders; its brand comes from its device record (D32).
      const device = await deviceFor(ctx.db, ctx.tenantId, context.cookies, 'kiosk');
      if (!device || device.kind !== 'kiosk' || device.status !== 'active' || !device.brandId) throw new AppError('This kiosk is not set up or is offline.', 'forbidden');
      // A repeat of a checkout that already made its order: that order, before any check that could now refuse it.
      const prior = input.checkoutKey ? await orderByCheckoutKey(ctx, input.checkoutKey) : null;
      if (prior) return kioskAnswer(ctx, prior);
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
      const { order, repeat } = await createOnce(ctx, {
        brandId: brand.id,
        session,
        channel: 'kiosk',
        deviceId: device.id,
        customerName: input.customerName,
        basket,
        checkoutKey: input.checkoutKey,
      });
      if (repeat) return kioskAnswer(ctx, order);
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
   * orders per trading session, and per phone (its cookie). With time slots (#58) the order names its collection time,
   * and `taken` means it has just gone: the phone keeps the basket and offers the nearest.
   */
  phoneCheckout: defineAction({
    input: z.object({
      lines: z.array(basketLine).min(1).max(50),
      customerName: customerName.pipe(z.string().min(1, 'Add your name, so we can call you.').max(40)),
      checkoutKey,
      collectAt: z.number().int().positive().optional(),
      /** Asked for on an order for a later day, when the owner wants it (#58). */
      phone: z.string().max(40).optional(),
    }),
    handler: (input, context) =>
      guarded('public', async (_: typeof input, ctx) => {
        const taken = { orderId: null, number: null, taken: true };
        // A repeat of a checkout that already made its order: that order, before the limits now count it.
        // The phone remembers its order (its cookie) on a repeat too: the first answer may never have arrived.
        const remember = (orderId: string, collectAt: number | null = null) =>
          context.cookies.set(PHONE_ORDERS_COOKIE, JSON.stringify(rememberOrder(context.cookies.get(PHONE_ORDERS_COOKIE)?.value, orderId)), {
            path: '/',
            httpOnly: true,
            sameSite: 'lax',
            secure: context.url.protocol === 'https:',
            // An earlier order for a later day must outlast this one.
            maxAge: phoneOrdersMaxAge(Math.max(collectAt ?? 0, furthest)),
          });
        const mine = readOrderIds(context.cookies.get(PHONE_ORDERS_COOKIE)?.value);
        const mineNow = await ordersByIds(ctx, mine);
        const furthest = Math.max(0, ...mineNow.map((o) => o.collectAt?.getTime() ?? 0));
        const prior = input.checkoutKey ? await orderByCheckoutKey(ctx, input.checkoutKey) : null;
        if (prior?.paymentState === 'expired' && prior.collectAt) return taken;
        if (prior?.paymentState === 'expired') throw new AppError('We’re very busy. Please order at the hatch.', 'conflict');
        if (prior) {
          remember(prior.id, prior.collectAt?.getTime());
          return { orderId: prior.id, number: prior.number };
        }
        const phone = await phoneOrdering(ctx);
        const { brand, slots } = phone;
        // The day they chose: today where the truck is, or a later day at the place it will be then.
        const laterDay = slots && input.collectAt ? phone.later.find((d) => d.state.starts.includes(input.collectAt!)) : undefined;
        const day = laterDay ?? slots;
        // An order for another trading day isn't part of the shift that's open now.
        const session = phone.state.session && (!input.collectAt || !slots || businessDate(new Date(input.collectAt), await dayStartsAt(ctx)) <= phone.state.session.businessDate) ? phone.state.session : null;
        if (phone.closed || (!session && !day?.place)) throw new AppError(phone.message, 'conflict');
        // At most 20 orders a minute from one address (D70, D75): a script can't flood the kitchen. Missing in tests.
        const limiter = env.PHONE_ORDER_LIMIT as RateLimit | undefined;
        const address = clientAddress(context.request);
        if (limiter && !(await limiter.limit({ key: `${ctx.tenantId}:${address}` })).success) {
          throw new AppError('A lot of orders are coming from this Wi-Fi or network. Please wait a minute, or order at the hatch.', 'conflict');
        }
        // With time slots, the slots themselves limit how much is waiting.
        const customerPhone = laterDay && slots?.settings.askPhone ? phoneNumber(input.phone ?? '') : '';
        if (customerPhone === null) throw new AppError('Add your phone number, so we can tell you if anything changes.');
        const unpaidAll = session && !slots ? await unpaidPhoneOrders(ctx, session.id) : 0;
        if (mineNow.filter((o) => o.paymentState === 'awaiting_payment').length >= PHONE_UNPAID_LIMIT)
          throw new AppError('Please pay for your last order at the window before ordering again.', 'conflict');
        if (unpaidAll >= BUSINESS_UNPAID_LIMIT) throw new AppError('We’re very busy. Please order at the hatch.', 'conflict');
        const ordering = await getSettings(ctx, orderingSettings, { brandId: brand.id, locationId: (laterDay?.place.locationId ?? session?.locationId ?? slots?.place?.locationId) || undefined });
        const menu = await loadBrandMenu(ctx, brand.id, ordering.menuId, { saleGraceMs: SALE_GRACE_MS });
        let basket;
        try {
          basket = priceBasket(input.lines, menu.catalog, { vatRegistered: !!brand.vatNumber, stock: laterDay ? undefined : menu.stock });
        } catch (e) {
          if (e instanceof PricingError) throw new AppError(laterDay && e.code === 'unknown_item' ? 'Some of your order isn’t on the menu that day. Choose another day, or order at the hatch.' : e.message);
          throw e;
        }
        // The owner's limits on one phone order (#47): it's paid at the window, so nobody orders a lot without paying.
        const tooBig = tooBigForPhone(input.lines.reduce((n, l) => n + l.quantity, 0), basket.totalPence, phone.phone);
        if (tooBig) throw new AppError(tooBig);
        // Its collection time, checked against what's booked now; the booking below checks again in the same step.
        let slot: { collectAt: Date; queueAt: Date; parts: NonNullable<ReturnType<typeof planOrder>> } | null = null;
        if (slots && day) {
          if (!input.collectAt) throw new AppError('Choose a collection time.');
          const parts = planOrder(slots.rules, day.state, input.collectAt, await portionsIn(ctx, basket.lines));
          if (!parts) return taken;
          slot = { collectAt: new Date(input.collectAt), queueAt: new Date(queueAt(slots.rules, input.collectAt, parts)), parts };
          if (!parts.length && (await unpaidForSlot(ctx, brand.id, slot.collectAt)) >= BUSINESS_UNPAID_LIMIT) return taken;
        }
        const { order, repeat } = await createOnce(ctx, { brandId: brand.id, session, locationId: day?.place?.locationId, collectAt: slot?.collectAt, queueAt: slot?.queueAt, channel: 'qr', customerName: input.customerName, customerPhone, basket, checkoutKey: input.checkoutKey });
        if (repeat) {
          if (order.paymentState === 'expired' && order.collectAt) return taken;
          if (order.paymentState === 'expired') throw new AppError('We’re very busy. Please order at the hatch.', 'conflict');
          remember(order.id, order.collectAt?.getTime());
          return { orderId: order.id, number: order.number };
        }
        if (slots && day?.place && slot && !(await bookSlots(ctx, day.place, order.id, slot.parts, slots.rules.limit))) {
          await dropUnplaced(ctx, order.id);
          return taken;
        }
        if (!slots && (await overPhoneLimit(ctx, order, BUSINESS_UNPAID_LIMIT))) throw new AppError('We’re very busy. Please order at the hatch.', 'conflict');
        const placed = await payAtWindow(ctx, order);
        remember(order.id, order.collectAt?.getTime());
        return { orderId: order.id, number: placed.number };
      })(input, context),
  }),

  /** The customer cancels their own order (#58): only the phone that placed it, which its cookie shows. */
  phoneCancel: defineAction({
    input: z.object({ orderId: id }),
    handler: (input, context) =>
      guarded('public', async ({ orderId }: typeof input, ctx) => {
        if (!readOrderIds(context.cookies.get(PHONE_ORDERS_COOKIE)?.value).includes(orderId)) throw new AppError('Please cancel on the phone that placed the order, or ask at the hatch.', 'forbidden');
        await cancelPhoneOrder(ctx, orderId);
      })(input, context),
  }),

  /**
   * Notifications about one order on this phone (#59, D90). The order's id is the only key, as on its page: on an iPhone
   * the Home Screen page may not have the cookie of the browser that ordered.
   */
  phoneAlertKey: defineAction({
    input: z.object({}),
    handler: guarded('public', async (_, ctx) => (await pushKeys(ctx.db)).publicKey),
  }),
  phoneAlerts: defineAction({
    input: z.object({
      orderId: id,
      endpoint: z.string().max(1000),
      p256dh: z.string().regex(/^[\w-]{87}=?$/),
      auth: z.string().regex(/^[\w-]{22}(==)?$/),
      lang: z.string().max(5),
      before: z.number().int().nullable(),
    }),
    handler: (input, context) => guarded('public', (i: typeof input, ctx) => saveAlert(ctx, i, `https://${context.url.host}`))(input, context),
  }),
  phoneAlertsOff: defineAction({
    input: z.object({ orderId: id, endpoint: z.string().max(1000) }),
    handler: guarded('public', ({ orderId, endpoint }, ctx) => removeAlert(ctx, orderId, endpoint)),
  }),
};

/** Kitchen display actions: the paired KDS (D43), or a manager in the admin. */
/** The kiosk's Cancel while the customer is at the card machine: cancels on the Terminal (its own orders only). */
export const kioskPaymentActions = {
  cancelCardPayment: defineAction({
  input: z.object({ orderId: z.string().min(1) }),
  handler: (input, context) =>
    guarded('public', async ({ orderId }: typeof input, ctx) => {
      const device = await deviceFor(ctx.db, ctx.tenantId, context.cookies, 'kiosk');
      const order = await getOrder(ctx, orderId);
      if (!device || !order || order.deviceId !== device.id) throw new AppError('Not this kiosk’s order.', 'forbidden');
      await cancelTerminalPayment(ctx, orderId);
    })(input, context),
  }),
};

/** An owner's or manager's PIN, when the business asks for one. */
const pin = z.string().regex(/^\d{4,6}$/).optional();
const KDS_RULE = { cancel: 'kdsCancel', refund: 'kdsRefund', comp: 'kdsComp' } as const;
const KDS_WORD = { cancel: 'cancel orders', refund: 'refund orders', comp: 'give orders free' } as const;

/**
 * On the KDS, cancel, refund and free follow the business's rules (Staff and access, D43). Giving money back, whichever
 * of the three does it, may need an owner's or manager's PIN (D75), and is then recorded as theirs. People in the admin are checked by their permission instead.
 */
async function kdsMay(ctx: Ctx, what: keyof typeof KDS_RULE, orderId: string, pin?: string): Promise<Ctx> {
  // From the KDS (its cookie), its rules apply even if someone is also signed in on that tablet.
  if (!ctx.device) return ctx;
  const rules = await getSettings(ctx, accessSettings);
  if (!rules[KDS_RULE[what]]) throw new AppError(`The kitchen display can’t ${KDS_WORD[what]}. Do it in the admin, or change this in Staff and access.`, 'forbidden');
  if (!rules.kdsRefundPin) return ctx;
  // Cancelling or freeing an order nobody has paid for gives nothing back.
  if (what !== 'refund' && (await refundableAmount(ctx, orderId)) <= 0) return ctx;
  const approver = await approverByPin(ctx, ctx.device, pin);
  return { ...ctx, user: { id: approver.id, name: approver.name, email: approver.email, role: approver.role, tenantId: approver.tenantId, can: [] } };
}

export const kdsActions = {
  /** Orders booked for later (#58): start one now, give it another time, close a time to new orders or open it again. */
  startEarly: defineAction({
    input: z.object({ orderId: id }),
    handler: guarded(kitchen('orders'), ({ orderId }, ctx) => startEarly(ctx, orderId)),
  }),
  moveOrder: defineAction({
    input: z.object({ orderId: id, start: z.number().int().positive(), over: z.boolean().default(false) }),
    handler: guarded(kitchen('orders'), ({ orderId, start, over }, ctx) => moveOrder(ctx, orderId, start, over)),
  }),
  closeTime: defineAction({
    input: z.object({ start: z.number().int().positive(), closed: z.boolean() }),
    handler: guarded(kitchen('orders'), ({ start, closed }, ctx) => closeTime(ctx, start, closed)),
  }),
  /** Stop taking orders for later days, or take them again. */
  stopLater: defineAction({
    input: z.object({ stopped: z.boolean() }),
    handler: guarded(kitchen('orders'), ({ stopped }, ctx) => stopLater(ctx, stopped)),
  }),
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
    input: adjustment.extend({ pin }),
    handler: guarded(kitchen('refunds'), async ({ pin, ...input }, ctx) => voidOrder(await kdsMay(ctx, 'cancel', input.orderId, pin), input)),
  }),
  comp: defineAction({
    input: adjustment.extend({ pin }),
    handler: guarded(kitchen('refunds'), async ({ pin, ...input }, ctx) => compOrder(await kdsMay(ctx, 'comp', input.orderId, pin), input)),
  }),
  /** Money back for the whole order (staff meals: cash orders refunded with "Staff meal"). */
  refund: defineAction({
    input: adjustment.extend({ pin }),
    handler: guarded(kitchen('refunds'), async ({ pin, ...input }, ctx) => refundOrder(await kdsMay(ctx, 'refund', input.orderId, pin), input)),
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
};

/** Close ordering (KDS or admin): kiosks show closed, and sold-out marks clear if the business wants that. */
async function closeOrdering(ctx: Ctx, brandId: string, countedCashPence: number | null) {
  await getBrand(ctx, brandId);
  const session = await closeSession(ctx, brandId, countedCashPence);
  const { clearSoldOutAtClose } = await getSettings(ctx, stockSettings, { brandId, locationId: session.locationId });
  if (clearSoldOutAtClose) await clearSoldOut(ctx, brandId);
  return { sessionId: session.id };
}

/** Today's open, pause, resume and close (#8, D86): owners and anyone who may change settings; the same rules as the KDS. */
const brandForm = z.object({ brandId: id });
const runsTheTruck = can('settings');

/** Back-office order actions: managers and owners. */
export const adminOrderActions = {
  startEarly: defineAction({
    accept: 'form',
    input: z.object({ orderId: id }),
    handler: guarded(can('orders'), ({ orderId }, ctx) => startEarly(ctx, orderId)),
  }),
  moveOrder: defineAction({
    accept: 'form',
    input: z.object({ orderId: id, start: z.coerce.number().int().positive(), over: z.preprocess((v) => v === 'on', z.boolean()) }),
    handler: guarded(can('orders'), async ({ orderId, start, over }, ctx) => {
      if ((await moveOrder(ctx, orderId, start, over)).full) throw new AppError(`${slotClock(start)} doesn’t have room for that order. Choose another time, or tick “Even if it’s full”.`, 'conflict');
    }),
  }),
  closeTime: defineAction({
    accept: 'form',
    input: z.object({ start: z.coerce.number().int().positive(), closed: z.enum(['yes', 'no']) }),
    handler: guarded(can('orders'), ({ start, closed }, ctx) => closeTime(ctx, start, closed === 'yes')),
  }),
  stopLater: defineAction({
    accept: 'form',
    input: z.object({ stopped: z.enum(['yes', 'no']) }),
    handler: guarded(can('orders'), ({ stopped }, ctx) => stopLater(ctx, stopped === 'yes')),
  }),
  openOrdering: defineAction({
    accept: 'form',
    input: brandForm.extend({
      locationId: z.string().nullish().transform((v) => v || null),
      float: z.preprocess((v) => (v === '' || v == null ? 0 : Math.round(Number(v) * 100)), z.number().int().min(0).max(1_000_000)),
    }),
    handler: guarded(runsTheTruck, async ({ brandId, locationId, float }, ctx) => {
      await getBrand(ctx, brandId);
      await openSession(ctx, brandId, locationId, false, float);
    }),
  }),
  pauseOrdering: defineAction({
    accept: 'form',
    // Minutes, or 0 for until resumed; and what customers see, kept for next time.
    input: brandForm.extend({ minutes: z.coerce.number().int().min(0).max(240), message: z.string().trim().max(160).nullish() }),
    handler: guarded(runsTheTruck, async ({ brandId, minutes, message }, ctx) => {
      await getBrand(ctx, brandId);
      if (message) await saveOverrides(ctx, orderingSettings, 'account', ctx.tenantId, { ...(await getOverrides(ctx, orderingSettings, 'account', ctx.tenantId)), pauseMessage: message });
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
  /** Trading somewhere else from now on (#70). */
  moveOrdering: defineAction({
    accept: 'form',
    input: brandForm.extend({ locationId: id }),
    handler: guarded(runsTheTruck, async ({ brandId, locationId }, ctx) => {
      await getBrand(ctx, brandId);
      await moveSession(ctx, brandId, locationId);
    }),
  }),
  closeOrdering: defineAction({
    accept: 'form',
    input: brandForm,
    // Cash counted is entered at the truck (the KDS or the end-of-day report), not from afar.
    handler: guarded(runsTheTruck, async ({ brandId }, ctx) => closeOrdering(ctx, brandId, null)),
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
