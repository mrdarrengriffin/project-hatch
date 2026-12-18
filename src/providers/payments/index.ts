import { square } from './square';
import type { PaymentProvider, ProviderId } from './types';

/** Every payment provider compiled into Hatch (D49). */
export const PAYMENT_PROVIDERS: Record<ProviderId, PaymentProvider> = { square };

export function paymentProvider(id: string): PaymentProvider | null {
  return Object.hasOwn(PAYMENT_PROVIDERS, id) ? PAYMENT_PROVIDERS[id as ProviderId] : null;
}
