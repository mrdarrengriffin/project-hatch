import { index, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { createdAt, id, tenantId, timestamp } from '../../db/columns';
import { brands, tenants } from '../tenancy/schema';

export type DeviceKind = 'kiosk' | 'kds' | 'printer' | 'terminal';

/** Kiosks, KDS screens, printers and card terminals, each belonging to a brand (design §7). */
export const devices = sqliteTable(
  'devices',
  {
    id: id(),
    tenantId: tenantId().references(() => tenants.id),
    brandId: text('brand_id').notNull().references(() => brands.id),
    kind: text('kind').$type<DeviceKind>().notNull(),
    name: text('name').notNull(),
    /** Shown in admin until the device is paired. */
    pairingCode: text('pairing_code'),
    pairedAt: timestamp('paired_at'),
    /** Hash of the long-lived device token (kiosk, KDS). */
    tokenHash: text('token_hash'),
    /** Square device id (terminal) or MAC address (printer). */
    externalId: text('external_id'),
    /** A kiosk's card terminal and printer; a KDS's printer. */
    terminalId: text('terminal_id'),
    printerId: text('printer_id'),
    lastSeenAt: timestamp('last_seen_at'),
    createdAt: createdAt(),
  },
  (t) => [index('devices_brand_idx').on(t.tenantId, t.brandId)],
);
