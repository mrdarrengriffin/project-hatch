/** Messages the truck's Durable Object broadcasts to connected screens. */
export type TruckEvent =
  | { type: 'order.paid'; orderId: string }
  | { type: 'order.status_changed'; orderId: string; statusId: string }
  /** Anything on the menu changed: products, groups, options, photos, sold out. Carries no data. */
  | { type: 'menu.changed' }
  /** A sale took stock items down to their warning level. Staff only. */
  | { type: 'stock.low'; items: { name: string; quantity: number; unit: 'each' | 'g' }[] };

/**
 * Who a socket is: `kds` sockets are signed-in staff (ticket checked); `menu` sockets are public
 * (kiosk, and admin/stock pages that only need to know the menu moved) and must never see order data.
 */
export type Audience = 'kds' | 'menu';
export const AUDIENCES: readonly Audience[] = ['kds', 'menu'];

export function audiencesFor(event: TruckEvent): readonly Audience[] {
  switch (event.type) {
    case 'order.paid':
    case 'order.status_changed':
    case 'stock.low':
      return ['kds'];
    case 'menu.changed':
      return ['kds', 'menu'];
  }
}

/** Header the Worker sets (overwriting anything the client sent) to tell the hub which audience a socket joins. */
export const AUDIENCE_HEADER = 'x-hatch-audience';

export function isAudience(value: string | null): value is Audience {
  return value !== null && (AUDIENCES as readonly string[]).includes(value);
}
