import { exports } from 'cloudflare:workers';
import { AUDIENCE_HEADER, DEVICE_HEADER, type Audience, type TruckEvent } from '~/modules/live/events';
import { reportProblem } from '~/modules/problems/service';
import { getDb } from '~/server/db';

function hub(tenantId: string) {
  return exports.TruckHub.getByName(tenantId);
}

/** Tell this truck's screens. Never throws: a failed broadcast must not fail a payment or a save. */
export async function notifyTruck(tenantId: string, event: TruckEvent): Promise<void> {
  try {
    await hub(tenantId).broadcast(event, tenantId);
  } catch (error) {
    await reportProblem(getDb(), tenantId, 'live', `Telling the screens about ${event.type} failed`, error);
  }
}

/** Make sure this truck's devices are being checked while it trades (#45). Never throws. */
export async function watchTruck(tenantId: string): Promise<void> {
  try {
    await hub(tenantId).watch(tenantId);
  } catch (error) {
    await reportProblem(getDb(), tenantId, 'live', 'Starting the device check failed', error);
  }
}

/** Drop a KDS's live connection: it was removed, taken offline or locked, so it hears no more (D75). Never throws. */
export async function disconnectScreen(tenantId: string, deviceId: string): Promise<void> {
  try {
    await hub(tenantId).disconnect(deviceId);
  } catch (error) {
    await reportProblem(getDb(), tenantId, 'live', 'Disconnecting a kitchen display failed', error);
  }
}

/**
 * Hand a WebSocket upgrade to the truck's Durable Object, joining `audience`. The header is set here,
 * replacing any the client sent, so a public socket can't claim to be a KDS.
 */
export function connectScreen(tenantId: string, request: Request, audience: Audience, deviceId?: string): Promise<Response> {
  const headers = new Headers(request.headers);
  headers.set(AUDIENCE_HEADER, audience);
  headers.delete(DEVICE_HEADER);
  if (deviceId) headers.set(DEVICE_HEADER, deviceId);
  return hub(tenantId).fetch(new Request(request, { headers }));
}
