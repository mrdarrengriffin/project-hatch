import type { Channel } from './schema';

/** How each channel is named to staff: in Orders, on receipts and in the KDS's recent orders. */
export const CHANNEL_NAMES: Record<Channel, string> = { kiosk: 'Kiosk', qr: 'Phone', web: 'Online', staff: 'Staff' };

/** The KDS groups phone and online orders under one tab, Click & Collect, as in the old system. */
export const KDS_CHANNEL_TABS: Record<Channel, string> = { kiosk: 'Kiosk', qr: 'Click & Collect', web: 'Click & Collect', staff: 'Staff' };

export const channelName = (c: string) => CHANNEL_NAMES[c as Channel] ?? c;
