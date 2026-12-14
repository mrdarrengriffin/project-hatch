import { defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { guarded, STAFF_ROLES } from '~/server/actions';
import { AppError, notFound } from '~/server/errors';
import { loadCatalog } from '~/modules/catalogue/menu';
import { MAX_LINE_QUANTITY, priceBasket, PricingError } from '~/modules/catalogue/pricing/price-basket';
import { startTerminalCheckout } from '~/modules/payments/service';
import { advanceOrderStatus, createPendingOrder } from './service';

const basketLine = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
  optionIds: z.array(z.string()).max(40),
});

export const orderActions = {
  /** Kiosk checkout: price on the server, create a pending order, start payment on the card machine. */
  checkout: defineAction({
    input: z.object({ lines: z.array(basketLine).min(1).max(50) }),
    handler: guarded('public', async ({ lines }, ctx) => {
      if (!ctx.tenant.orderingOpen) throw new AppError('Ordering is paused right now.', 'conflict');
      const { catalog, stock } = await loadCatalog(ctx.db, ctx.tenantId);
      let basket;
      try {
        basket = priceBasket(lines, catalog, stock);
      } catch (e) {
        if (e instanceof PricingError) throw new AppError(e.message);
        throw e;
      }
      const order = await createPendingOrder(ctx.db, ctx.tenantId, 'kiosk', basket);
      const payment = await startTerminalCheckout(order);
      return { orderId: order.id, totalPence: order.totalPence, payment };
    }),
  }),
};

export const kdsActions = {
  /** Tap on a KDS ticket: move the order to its next status. */
  advance: defineAction({
    input: z.object({ orderId: z.string().min(1) }),
    handler: guarded(STAFF_ROLES, async ({ orderId }, { db, tenantId }) => {
      const order = await advanceOrderStatus(db, tenantId, orderId);
      if (!order) throw notFound('Order');
      return { orderId: order.id, statusId: order.statusId };
    }),
  }),
};
