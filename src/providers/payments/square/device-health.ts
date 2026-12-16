import type { SquareDevice } from './api';

/**
 * A Square Terminal's health as Hatch shows it (D40), from Square's Devices API. Square refreshes it about every
 * 15 minutes and calls a device that hasn't reported for about 30 minutes offline, so this is "recent", not live.
 */
export interface TerminalHealth {
  /** Square's view: available, needs attention, or offline. */
  status: 'available' | 'attention' | 'offline' | 'unknown';
  /** Battery percentage, and whether it's on charge (external power). */
  battery: number | null;
  charging: boolean | null;
  /** Wi-Fi (with signal, if Square says) or Ethernet. */
  connection: 'wifi' | 'ethernet' | null;
  network: string | null;
  signal: number | null;
  ip: string | null;
  model: string | null;
  serial: string | null;
  osVersion: string | null;
  appVersion: string | null;
  /** When Square last heard from the Terminal, and when Hatch asked. */
  reportedAt: string | null;
  checkedAt: string;
}

/** Wi-Fi signal in words. Real Terminals report dBm (e.g. -53); Square's docs show small numbers (bars). */
export function signalWord(signal: number | null): string | null {
  if (signal === null) return null;
  if (signal < 0) return signal >= -60 ? 'strong' : signal >= -70 ? 'OK' : 'weak';
  return signal >= 3 ? 'strong' : signal === 2 ? 'OK' : 'weak';
}

/** Below this, and not charging, staff are told to plug it in. */
export const LOW_BATTERY = 20;

export function readHealth(d: SquareDevice, now = new Date()): TerminalHealth {
  const raw = typeof d.status === 'string' ? d.status : d.status?.category;
  const status = raw === 'AVAILABLE' ? 'available' : raw === 'NEEDS_ATTENTION' ? 'attention' : raw === 'OFFLINE' ? 'offline' : 'unknown';
  const part = <K extends keyof NonNullable<SquareDevice['components']>[number]>(type: string, key: K) =>
    d.components?.find((c) => c.type === type)?.[key];
  const battery = part('BATTERY', 'battery_details');
  const wifi = part('WIFI', 'wifi_details');
  const ethernet = part('ETHERNET', 'ethernet_details');
  const app = part('APPLICATION', 'application_details');
  const connection = ethernet?.active ? 'ethernet' : wifi?.active ? 'wifi' : null;
  return {
    status,
    battery: typeof battery?.visible_percent === 'number' ? battery.visible_percent : null,
    // Square reports external power, e.g. AVAILABLE_CHARGING; "insufficient" power isn't charging it.
    charging: battery?.external_power ? battery.external_power === 'AVAILABLE_CHARGING' : null,
    connection,
    network: connection === 'wifi' ? (wifi?.ssid ?? null) : null,
    signal: connection === 'wifi' ? (wifi?.signal_strength?.value ?? null) : null,
    ip: connection === 'ethernet' ? (ethernet?.ip_address_v4 ?? null) : (wifi?.ip_address_v4 ?? wifi?.ip_v4_address ?? null),
    // The model may already start with the maker ("Square Terminal").
    model: d.attributes?.manufacturer && d.attributes.model?.startsWith(d.attributes.manufacturer) ? d.attributes.model : [d.attributes?.manufacturer, d.attributes?.model].filter(Boolean).join(' ') || null,
    serial: d.attributes?.manufacturers_id ?? null,
    osVersion: d.attributes?.version ?? null,
    appVersion: app?.version ?? null,
    reportedAt: d.attributes?.updated_at ?? null,
    checkedAt: now.toISOString(),
  };
}

/** What staff need to do about it, if anything: shown on the KDS bell and beside the card machine. */
export function healthProblem(h: TerminalHealth | undefined): { kind: 'bad' | 'warn'; text: string } | null {
  if (!h) return null;
  if (h.status === 'offline') return { kind: 'bad', text: 'Disconnected: check it is on and has Wi-Fi' };
  if (h.battery !== null && h.battery <= LOW_BATTERY && h.charging === false) return { kind: 'warn', text: `Battery ${h.battery}%: plug it in` };
  if (h.status === 'attention') return { kind: 'warn', text: 'Needs attention: check its screen' };
  return null;
}
