import type { StockUnit } from '~/db/schema';

/**
 * Messages the account's Durable Object broadcasts to connected screens. The catalogue is shared, so menu
 * changes go to everyone; order and ordering events carry a brand id and screens ignore other brands'.
 */
export type TruckEvent =
  /** An order reached the kitchen, changed status, was ticked, paid in cash, voided, refunded or comped. */
  | { type: 'order.changed'; brandId: string; orderId: string }
  /** Ordering opened, paused, resumed or closed. Kiosks show it, so it is public (no order data). */
  | { type: 'ordering.changed'; brandId: string }
  /** Anything on the menu changed: items, lists, photos, sold out, stock. Carries no data. */
  | { type: 'menu.changed' }
  /** A kiosk asked to join, was accepted, renamed, taken offline or removed (null brand: a join request). */
  | { type: 'device.changed'; brandId: string | null }
  /**
   * The public echo of `order.changed` for kiosks (#16): the queue moved, so the waiting time may have. Only the brand
   * id, never order data. Sent by the hub, not by core.
   */
  | { type: 'queue.changed'; brandId: string }
  /** The kitchen's notifications were seen or cleared on one of its displays (#45). Staff only. */
  | { type: 'alerts.changed'; brandId: string }
  /** A sale took ingredients down to their warning level. Staff only. */
  | { type: 'stock.low'; brandId: string; items: { name: string; quantity: number; unit: StockUnit }[] };

/**
 * Who a socket is: `kds` sockets are signed-in staff (ticket checked); `menu` sockets are public
 * (kiosk, and admin/stock pages that only need to know the menu moved) and must never see order data.
 */
export type Audience = 'kds' | 'menu';
export const AUDIENCES: readonly Audience[] = ['kds', 'menu'];

export function audiencesFor(event: TruckEvent): readonly Audience[] {
  switch (event.type) {
    case 'order.changed':
    case 'stock.low':
    case 'alerts.changed':
      return ['kds'];
    case 'menu.changed':
    case 'ordering.changed':
    case 'device.changed':
      return ['kds', 'menu'];
    case 'queue.changed':
      return ['menu'];
  }
}

/** What public sockets hear about a staff-only event, if anything: an order change becomes `queue.changed`. */
export function publicEcho(event: TruckEvent): TruckEvent | null {
  return event.type === 'order.changed' ? { type: 'queue.changed', brandId: event.brandId } : null;
}

/** Header the Worker sets (overwriting anything the client sent) to tell the hub which audience a socket joins. */
export const AUDIENCE_HEADER = 'x-hatch-audience';
/** The same for which KDS a `kds` socket is, so removing or locking it can close the socket. */
export const DEVICE_HEADER = 'x-screen-device';
/** The last thing a removed or locked KDS hears: reconnect, which checks it again. */
export const RECHECK = 'screen.recheck';

export function isAudience(value: string | null): value is Audience {
  return value !== null && (AUDIENCES as readonly string[]).includes(value);
}
