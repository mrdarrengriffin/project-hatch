import { index, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { createdAt, id, tenantId, timestamp } from '../../db/columns';
import type { PrinterData } from '../../providers/printers/types';
import type { CardMachineHealth, ProviderEnvironment, ProviderId } from '../../providers/payments/types';

/** A card machine paired to a kiosk (D36, D49). Test-mode ones are the provider's simulated card machines. */
export interface TerminalInfo {
  /** Whose card machine it is (D49); rows from before providers are Square's. */
  provider?: ProviderId;
  environment?: ProviderEnvironment;
  /** The provider's pairing code while pairing; it expires at `pairBy`. */
  deviceCodeId?: string;
  pairBy?: string;
  /** Staff paused card on this card machine (e.g. being repaired); pairing is kept. */
  paused?: boolean;
  /** What the provider last reported about the machine (battery, connection), checked every few minutes (D40). */
  health?: CardMachineHealth;
}

/** What a kiosk tablet tells Hatch about itself when it checks in (D41). Battery is only known on Android Chrome. */
export interface KioskReport {
  battery: number | null;
  charging: boolean | null;
  /** The browser's guess at the connection, e.g. wifi, cellular, 4g; null when it won't say. */
  connection: string | null;
  screen: string;
  /** Tablet make and model where the browser shares it (Chrome on Android), e.g. Samsung SM-X200. */
  model?: string | null;
  browser: string | null;
  os: string | null;
  /** What it's showing: the welcome screen, the menu, a customer's order, waiting for payment, or paused/closed. */
  view: 'welcome' | 'menu' | 'ordering' | 'paying' | 'thanks' | 'stopped';
  /** Script errors since the page loaded, and the last one. */
  errors: number;
  lastError: string | null;
  reportedAt: string;
  /** Set when the kiosk tab was closed (it says goodbye), so screens know straight away. */
  closedAt?: string;
}

/** A kiosk or kitchen display opened from the admin (D84), not a tablet on the truck: closing it is never a problem. */
export interface ScreenInfo {
  fromAdmin?: boolean;
}

export interface KioskInfo {
  report?: KioskReport;
}

/** A KDS unlocked with the screen PIN stays unlocked until then (D43). */
export interface KdsInfo {
  unlockedUntil?: string;
}
import { brands, tenants } from '../tenancy/schema';

export type DeviceKind = 'kiosk' | 'kds' | 'printer' | 'terminal';

/**
 * `pending`: a tablet asked to join and waits for staff to accept it on the KDS. `active`: in use.
 * `offline`: taken offline by staff (the kiosk shows "please order at the window"). `rejected`: staff said no; the
 * tablet stops asking until someone starts again on it.
 */
export type DeviceStatus = 'pending' | 'active' | 'offline' | 'rejected';

/** Kiosks, KDS screens, printers and card terminals (design §7, D32). */
export const devices = sqliteTable(
  'devices',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    /** Set when staff accept the device on a brand's KDS; null while pending. */
    brandId: text('brand_id').references(() => brands.id),
    kind: text('kind').$type<DeviceKind>().notNull(),
    name: text('name').notNull(),
    status: text('status').$type<DeviceStatus>().notNull().default('active'),
    /** Short code shown on both the tablet and the KDS while pending, so staff accept the right one. */
    pairingCode: text('pairing_code'),
    /** Hash of the tablet's long-lived device key (kept in an httpOnly cookie on the tablet). */
    tokenHash: text('token_hash'),
    /** The provider's device id (card machine) or MAC address (printer). */
    externalId: text('external_id'),
    /** A kiosk's card terminal and printer; a KDS's printer. */
    terminalId: text('terminal_id'),
    printerId: text('printer_id'),
    /** What a printer reports about itself, read only by its provider (D33); a card machine's provider details (D36). */
    info: text('info', { mode: 'json' }).$type<PrinterData & TerminalInfo & KioskInfo & KdsInfo & ScreenInfo>(),
    /** A card machine's kiosk (D36). */
    kioskId: text('kiosk_id'),
    pairedAt: timestamp('paired_at'),
    lastSeenAt: timestamp('last_seen_at'),
    createdAt: createdAt(),
  },
  (t) => [index('devices_brand_idx').on(t.tenantId, t.brandId), index('devices_token_idx').on(t.tokenHash)],
);
