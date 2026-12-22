/**
 * Small pure rules about payments, shared by the server and tested on their own.
 */

/**
 * Test mode (D44): the business's payments mode is test and a test connection exists. Without a
 * connection (the dev simulator) nothing is shown or flagged: the simulator is development, not a test till.
 */
export function isTestMode(environment: 'production' | 'sandbox', connections: readonly { environment: 'production' | 'sandbox' }[]): boolean {
  return environment === 'sandbox' && connections.some((c) => c.environment === 'sandbox');
}

export type RefundFlag = 'pending' | 'failed';

/**
 * What the KDS ticket says about an order's card refunds: `pending` while the provider hasn't settled one, `failed` when
 * the latest one failed (a later refund that went through clears it), otherwise nothing.
 */
export function refundFlag(refunds: readonly { state: string; createdAt: Date | number }[]): RefundFlag | null {
  if (refunds.some((r) => r.state === 'pending' || r.state === 'requested')) return 'pending';
  const latest = [...refunds].sort((a, b) => +b.createdAt - +a.createdAt)[0];
  return latest?.state === 'failed' ? 'failed' : null;
}
