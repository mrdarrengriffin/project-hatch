/**
 * What core needs from a payment provider (D49). A provider (`src/providers/payments/<id>/`) is an account Hatch
 * connects to; it declares what it can do (`capabilities`) and turns its own API into the shapes below, so orders,
 * the kiosk and the KDS never see a provider's field names or errors. Plan: `docs/providers.md`.
 */

export type ProviderId = 'square' | 'standalone';
export type ProviderEnvironment = 'production' | 'sandbox';

/**
 * Card machine levels: `full` (Hatch sends the amount; a webhook says it's paid), `partial` (Hatch sends the amount
 * and has to keep asking), `standalone` (staff key the amount in and tap Paid; no API).
 */
export type CardMachineLevel = 'full' | 'partial' | 'standalone';

export interface Capabilities {
  /** How a business connects its account. */
  connect: 'oauth' | 'api_key' | 'none';
  /** A sandbox for test mode (D44), with simulated card machines. */
  testMode: boolean;
  cardMachines: null | {
    level: CardMachineLevel;
    /** How a machine joins: a code typed on it, chosen from the account's machines, or just named. */
    pairing: 'code' | 'list' | 'none';
    /** The kiosk's Cancel can stop a payment on the machine. */
    cancel: boolean;
    /** The machine asks the customer for a tip. */
    tipping: boolean;
    /** The provider reports battery, connection and online status. */
    health: boolean;
  };
  /** Card refunds through the API, or by hand on the provider's own app or machine. */
  refunds: 'api' | 'manual';
}

/** A provider's error, with its message in words staff can act on. Core shows `message`. */
export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
  ) {
    super(message);
  }
}

/** A connection's credentials, ready to use (tokens decrypted and fresh). */
export interface Access {
  environment: ProviderEnvironment;
  token: string;
  /** The provider's location (shop) the brand takes payments at, if it has them. */
  locationId: string | null;
  currency: string;
}

// ---------- Connecting (OAuth) ----------

export interface Tokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
  /** The provider's id for the business's account. */
  accountId: string;
}

export interface ProviderLocation {
  id: string;
  name: string;
  currency: string | null;
  businessName: string | null;
}

// ---------- Card machine payments ----------

export interface NewCheckout {
  /** Hatch's payment id: a retried request can never charge twice. */
  idempotencyKey: string;
  amountPence: number;
  /** The provider's id for the card machine. */
  deviceId: string;
  /** Hatch's order id, so the payment can be traced from the provider's dashboard. */
  referenceId: string;
  note: string;
  allowTipping: boolean;
  skipReceiptScreen: boolean;
}

export type CheckoutResult =
  | { id: string; status: 'pending' }
  | { id: string; status: 'completed'; paymentId: string }
  | { id: string; status: 'cancelled' };

export interface RefundResult {
  id: string;
  status: 'pending' | 'completed' | 'failed';
  /** The provider rejected it outright (rather than it failing later). */
  rejected?: boolean;
}

// ---------- Card machines ----------

export interface PairingCode {
  id: string;
  /** What staff type on the machine. */
  code: string;
  pairBy: string | null;
}

/**
 * A card machine's health as Hatch shows it (D40). Providers refresh it every few minutes at best, so it's "recent",
 * not live.
 */
export interface CardMachineHealth {
  status: 'available' | 'attention' | 'offline' | 'unknown';
  /** Battery percentage, and whether it's on charge. */
  battery: number | null;
  charging: boolean | null;
  connection: 'wifi' | 'ethernet' | null;
  network: string | null;
  /** Wi-Fi signal: dBm (negative) or bars (small positive), whichever the provider gives. */
  signal: number | null;
  ip: string | null;
  model: string | null;
  serial: string | null;
  osVersion: string | null;
  appVersion: string | null;
  /** When the provider last heard from the machine, and when Hatch asked. */
  reportedAt: string | null;
  checkedAt: string;
}

// ---------- Webhooks ----------

/** What a provider's webhook was about, in Hatch's terms. */
export type ProviderEvent =
  | { type: 'checkout'; checkout: CheckoutResult }
  | { type: 'refund'; refund: RefundResult }
  | { type: 'paired'; codeId: string; deviceId: string }
  | { type: 'revoked'; accountId: string }
  | { type: 'ignored'; name: string };

export interface PaymentProvider {
  id: ProviderId;
  /** As staff see it, e.g. "Square". */
  name: string;
  /** One line for the list of card providers to connect. */
  description: string;
  /**
   * When test mode can also be connected by pasting a test access token (its test login being awkward): where the
   * owner finds one. Settings → Payments then offers the token box.
   */
  testTokenHint?: string;
  capabilities: Capabilities;
  /** Set up on this server (its app credentials are present) for this environment. */
  available(environment: ProviderEnvironment): boolean;
  /** Names of the server settings still missing, for the admin. Never values. */
  missingConfig(environment: ProviderEnvironment): string[];

  // Each ability below is optional: a provider has the ones its capabilities say (a standalone card machine has
  // none). Core reaches them through `need()` (`./index.ts`), which explains when one is missing.

  // Connecting (OAuth providers).
  authorizeUrl?(environment: ProviderEnvironment, state: string): string;
  exchangeCode?(environment: ProviderEnvironment, code: string): Promise<Tokens>;
  refresh?(environment: ProviderEnvironment, refreshToken: string): Promise<Tokens>;
  revoke?(environment: ProviderEnvironment, accessToken: string): Promise<void>;
  /** The provider's error means the business withdrew access: reconnecting is the only fix. */
  isRevoked?(e: unknown): boolean;
  locations?(environment: ProviderEnvironment, accessToken: string): Promise<ProviderLocation[]>;

  // Card machine payments (levels full and partial).
  startCheckout?(a: Access, c: NewCheckout): Promise<CheckoutResult>;
  getCheckout?(a: Access, id: string): Promise<CheckoutResult>;
  cancelCheckout?(a: Access, id: string): Promise<CheckoutResult>;
  /** The tip on a completed payment, in pence. */
  tipOn?(a: Access, paymentId: string): Promise<number>;

  // Refunds (refunds: 'api').
  refund?(a: Access, r: { idempotencyKey: string; paymentId: string; amountPence: number; reason: string }): Promise<RefundResult>;
  getRefund?(a: Access, id: string): Promise<RefundResult>;

  // Card machines (pairing: 'code', health).
  createPairingCode?(a: Access, name: string, idempotencyKey: string): Promise<PairingCode>;
  checkPairingCode?(a: Access, id: string): Promise<{ status: 'waiting' | 'paired' | 'expired'; deviceId?: string }>;
  health?(a: Access, deviceId: string): Promise<CardMachineHealth>;
  /** Test mode's simulated card machines. */
  testDevices: readonly { id: string; name: string }[];

  /** Check a webhook's signature (null: not genuine) and say what it was about. Providers without webhooks have none. */
  webhook?(request: { url: URL; body: string; headers: Headers }): Promise<ProviderEvent | null>;
}
