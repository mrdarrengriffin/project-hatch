import type { CardMachineHealth } from '../types';
import type { SquareDevice } from './api';

/**
 * A Square Terminal's health from Square's Devices API (D40). Square refreshes it about every 15 minutes and calls a
 * device that hasn't reported for about 30 minutes offline.
 */
export function readHealth(d: SquareDevice, now = new Date()): CardMachineHealth {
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
