/** Phone ordering's limits and the phone's remembered orders (#29, D64). Pure, so it can be tested. */

/** At most this many unpaid phone orders at once in a trading session, so a prank can't flood the kitchen. */
export const BUSINESS_UNPAID_LIMIT = 25;
/** At most this many unpaid orders from one phone: pay for the last at the window before ordering again. */
export const PHONE_UNPAID_LIMIT = 2;
/** The cookie remembering a phone's recent orders (ids), so it can find its order page again. */
export const PHONE_ORDERS_COOKIE = 'phone-orders';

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
