import type { Ctx } from '~/server/context';
import { listTerminals } from '~/modules/payments/terminals';
import { listDevices, listKiosks } from './service';
import { kioskState, printerState, summarise, terminalState, type DeviceState, type DeviceSummary } from './health';

/** A brand's devices in one line and a list (D41): what Today and the Console's health board show, so they agree. */
export interface DeviceGlance extends DeviceSummary {
  devices: { kind: string; name: string; state: DeviceState }[];
}

export async function devicesAtAGlance(ctx: Ctx, brandId: string, trading: boolean): Promise<DeviceGlance> {
  const [kiosks, printers, terminals] = await Promise.all([listKiosks(ctx, brandId), listDevices(ctx, brandId, 'printer'), listTerminals(ctx)]);
  const o = { trading };
  const devices = [
    ...kiosks.map((k) => ({ kind: 'Kiosk', name: k.name, state: kioskState(k, o) })),
    ...terminals.map((t) => ({ kind: 'Card machine', name: t.name, state: terminalState(t) })),
    ...printers.map((p) => ({ kind: 'Printer', name: p.name, state: printerState(p, o) })),
  ];
  return { devices, ...summarise(devices.map((d) => d.state)) };
}
