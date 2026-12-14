import { paymentsMode } from '~/server/config';
import type { Order } from '~/modules/orders/service';

export interface TerminalCheckout {
  mode: 'simulated' | 'square';
  checkoutId: string;
}

/**
 * Starts payment for an order on the truck's card machine.
 * The result never comes back here: it arrives later by webhook (or the simulator), which marks the order.
 */
export async function startTerminalCheckout(order: Order): Promise<TerminalCheckout> {
  if (paymentsMode() === 'simulated') {
    return { mode: 'simulated', checkoutId: `sim_${order.id}` };
  }
  // Square Terminal API (POST /v2/terminals/checkouts) goes here.
  throw new Error('Square Terminal payments are not implemented yet');
}
