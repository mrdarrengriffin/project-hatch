import { tabletName } from './health';
import type { Device } from './service';

/**
 * The details line under each device in Devices (D41): what it is and what it last said, in plain words. Shared by
 * the KDS and the admin so both describe a device the same way.
 */
export function printerDetails(p: Device, stats?: { printed: number; failed: number }, queued = 0): string[] {
  const i = p.info;
  const extras = [i?.accessories?.display && 'customer display', i?.accessories?.scanner && 'barcode scanner'].filter(Boolean);
  return [
    i?.clientType ?? 'Star CloudPRNT',
    i?.clientVersion && `firmware ${i.clientVersion}`,
    i?.paperWidthMm && `${i.paperWidthMm} mm paper`,
    extras.length ? `${extras.join(' and ')} connected` : null,
    stats && `${stats.printed} printed${stats.failed ? `, ${stats.failed} failed` : ''} in 24 hours`,
    queued ? `${queued} waiting to print` : null,
  ].filter((x): x is string => !!x);
}

export function kioskDetails(k: Device, ordersToday = 0): string[] {
  const r = k.info?.report;
  const view = r && { welcome: 'showing the welcome screen', menu: 'showing the menu', ordering: 'a customer is ordering', paying: 'waiting for payment', thanks: 'showing an order number', stopped: 'showing the paused or closed screen' }[r.view];
  return [
    `${ordersToday} order${ordersToday === 1 ? '' : 's'} today`,
    view,
    tabletName(r?.model),
    r?.battery !== null && r?.battery !== undefined && `battery ${r.battery}%${r.charging ? ' (charging)' : ''}`,
    r?.connection && r.connection !== 'unknown' && r.connection,
    [r?.browser, r?.os].filter(Boolean).join(' on ') || null,
    r?.screen,
    r?.errors ? `${r.errors} error${r.errors === 1 ? '' : 's'} since it loaded` : null,
  ].filter((x): x is string => !!x);
}
