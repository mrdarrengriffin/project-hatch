/** Phone ordering's limits and the phone's remembered orders (#29, D64). Pure, so it can be tested. */

/** At most this many unpaid phone orders at once in a trading session, so a prank can't flood the kitchen. */
export const BUSINESS_UNPAID_LIMIT = 25;
/** At most this many unpaid orders from one phone: pay for the last at the window before ordering again. */
export const PHONE_UNPAID_LIMIT = 2;
/** The cookie remembering a phone's recent orders (ids), so it can find its order page again. */
export const PHONE_ORDERS_COOKIE = 'phone-orders';

/** How long a phone remembers its orders: until the last day it can have ordered for, two weeks ahead, has passed (#58). */
export const phoneOrdersMaxAge = (collectAt: number | null, now = Date.now()) => Math.max(16 * 3600, collectAt === null ? 0 : Math.ceil((collectAt - now) / 1000) + 86_400);

/** A phone number as typed, without its spaces and marks, or null when it can't be one. */
export function phoneNumber(typed: string): string | null {
  const n = typed.replace(/[\s().-]/g, '');
  return /^\+?\d{10,15}$/.test(n) ? n : null;
}

/** The ids kept in the cookie: the newest first, at most five. */
export function rememberOrder(cookie: string | undefined, orderId: string): string[] {
  return [orderId, ...readOrderIds(cookie).filter((id) => id !== orderId)].slice(0, 5);
}

export function readOrderIds(cookie: string | undefined): string[] {
  if (!cookie) return [];
  try {
    const ids = JSON.parse(cookie) as unknown;
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/.test(x)).slice(0, 5) : [];
  } catch {
    return [];
  }
}

/**
 * Why one phone order is too big for the owner's limits (#47), or null. Phone orders are paid at the window, so the
 * limits stop one person ordering a lot without paying.
 */
export function tooBigForPhone(itemCount: number, totalPence: number, limits: { maxItems: number; maxOrderPence: number }): string | null {
  if (itemCount <= limits.maxItems && totalPence <= limits.maxOrderPence) return null;
  return `That’s a big order for a phone. Please order at the hatch (up to ${limits.maxItems} items or £${(limits.maxOrderPence / 100).toFixed(2)} here).`;
}

/**
 * The moment a customer can no longer cancel an order with a collection time (#58), or null when they can't at all. The
 * owner's cut-off, but never after it joins the kitchen's queue.
 */
export function cancelBy(order: { collectAt: Date | null; queueAt: Date | null }, until: 'start' | '30' | '60' | '120' | 'never'): number | null {
  if (!order.collectAt || !order.queueAt || until === 'never') return null;
  const start = order.queueAt.getTime();
  return until === 'start' ? start : Math.min(start, order.collectAt.getTime() - Number(until) * 60_000);
}
