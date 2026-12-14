import { ActionError, defineAction } from 'astro:actions';
import { z } from 'astro/zod';
import { loadCatalog } from '../server/catalog';
import { getDb } from '../server/db';
import { advanceOrderStatus, createPendingOrder } from '../server/orders/orders';
import { startTerminalCheckout } from '../server/payments/payments';
import { MAX_LINE_QUANTITY, priceBasket, PricingError } from '../server/pricing/price-basket';
import { menuActions, stockActions } from './menu';
import { requireRole, STAFF_ROLES } from './require-role';

const basketLine = z.object({
  productId: z.string().min(1),
  quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
  optionIds: z.array(z.string()).max(40),
});

export const server = {
  /** Kiosk checkout: price on the server, create a pending order, start payment on the card machine. */
  checkout: defineAction({
    input: z.object({ lines: z.array(basketLine).min(1).max(50) }),
    handler: async ({ lines }, { locals }) => {
      const { tenant } = locals;
      if (!tenant.orderingOpen) {
        throw new ActionError({ code: 'CONFLICT', message: 'Ordering is paused right now.' });
      }
      const db = getDb();
      let basket;
      try {
        const { catalog, stock } = await loadCatalog(db, tenant.id);
        basket = priceBasket(lines, catalog, stock);
      } catch (e) {
        if (e instanceof PricingError) throw new ActionError({ code: 'BAD_REQUEST', message: e.message });
        throw e;
      }
      const order = await createPendingOrder(db, tenant.id, 'kiosk', basket);
      const payment = await startTerminalCheckout(order);
      return { orderId: order.id, totalPence: order.totalPence, payment };
    },
  }),

  kds: {
    /** Tap on a KDS ticket: move the order to its next status. */
    advance: defineAction({
      input: z.object({ orderId: z.string().min(1) }),
      handler: async ({ orderId }, { locals }) => {
        requireRole(locals.user, STAFF_ROLES);
        const order = await advanceOrderStatus(getDb(), locals.tenant.id, orderId);
        if (!order) throw new ActionError({ code: 'NOT_FOUND', message: 'Order not found.' });
        return { orderId: order.id, statusId: order.statusId };
      },
    }),
  },

  menu: menuActions,
  stock: stockActions,
};
