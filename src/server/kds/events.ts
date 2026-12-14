/** Messages the truck's Durable Object broadcasts to every connected KDS. */
export type TruckEvent =
  | { type: 'order.paid'; orderId: string }
  | { type: 'order.status_changed'; orderId: string; statusId: string };
