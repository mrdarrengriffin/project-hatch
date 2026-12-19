import { ProviderError, type PaymentProvider } from './types';

/** The abilities a provider may not have (D49). */
type Ability = { [K in keyof PaymentProvider]-?: undefined extends PaymentProvider[K] ? K : never }[keyof PaymentProvider];

/**
 * One of a provider's optional abilities, or a plain error when it doesn't have it (core checks capabilities first, so
 * this is a backstop, not the usual path).
 */
export function need<K extends Ability>(provider: PaymentProvider, ability: K): NonNullable<PaymentProvider[K]> {
  const f = provider[ability];
  if (typeof f !== 'function') throw new ProviderError(`${provider.name} can’t do that from Hatch.`, 0, 'unsupported');
  return (f as (...args: unknown[]) => unknown).bind(provider) as NonNullable<PaymentProvider[K]>;
}
