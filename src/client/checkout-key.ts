/**
 * The key for one checkout (#47, A8). The same order sent again, after no answer came back (weak signal, a timeout),
 * reuses the key, so the server returns the order it already made instead of making a second. Any answer from the
 * server, or a different order (basket, name or way to pay changed), starts a new key.
 */
export class CheckoutKey {
  private key: string | null = null;
  private of = '';

  /** The key for this order: the last one if it's the same order and got no answer, else a new one. */
  for(order: unknown): string {
    const of = JSON.stringify(order);
    if (!this.key || of !== this.of) {
      this.key = crypto.randomUUID();
      this.of = of;
    }
    return this.key;
  }

  /** The server answered (an order, or a refusal): the next checkout is a new one. */
  answered() {
    this.key = null;
  }
}
