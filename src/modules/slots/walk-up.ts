import { and, eq } from 'drizzle-orm';
import { orderLines, tradingSessions } from '~/db/schema';
import type { Ctx } from '~/server/context';
import { log } from '~/server/log';
import { placeState, portionsIn, slotsOn } from './offer';
import { planWalkUp } from './plan';
import { bookWalkUp } from './service';
import { rulesFrom } from './settings';

/**
 * A kiosk order's food uses up slots, when the owner counts them (#58), so phone customers see later times. It reacts to
 * an order already placed: whatever goes wrong here, the order stands (D55).
 */
export async function countWalkUp(ctx: Ctx, order: { id: string; brandId: string; sessionId: string | null; collectAt: Date | null }): Promise<void> {
  try {
    if (order.collectAt || !order.sessionId) return;
    const settings = await slotsOn(ctx);
    if (!settings?.countKiosk) return;
    const session = await ctx.db.query.tradingSessions.findFirst({ where: and(eq(tradingSessions.tenantId, ctx.tenantId), eq(tradingSessions.id, order.sessionId)) });
    if (!session?.locationId) return;
    const lines = await ctx.db.select({ itemId: orderLines.itemId, quantity: orderLines.quantity }).from(orderLines).where(and(eq(orderLines.tenantId, ctx.tenantId), eq(orderLines.orderId, order.id)));
    const [here, portions] = await Promise.all([placeState(ctx, settings, order.brandId, session), portionsIn(ctx, lines)]);
    if (here) await bookWalkUp(ctx, here.place, order.id, planWalkUp(rulesFrom(settings), here.state, Date.now(), portions));
  } catch (e) {
    log.error('Time slots: a kiosk order wasn’t counted', e, { orderId: order.id });
  }
}
