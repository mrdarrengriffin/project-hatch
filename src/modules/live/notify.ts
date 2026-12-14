import { exports } from 'cloudflare:workers';
import { AUDIENCE_HEADER, type Audience, type TruckEvent } from '~/modules/live/events';

function hub(tenantId: string) {
  return exports.TruckHub.getByName(tenantId);
}

/** Tell this truck's screens. Never throws: a failed broadcast must not fail a payment or a save. */
export async function notifyTruck(tenantId: string, event: TruckEvent): Promise<void> {
  try {
    await hub(tenantId).broadcast(event);
  } catch (error) {
    console.error('KDS broadcast failed', { tenantId, event, error });
  }
}

/**
 * Hand a WebSocket upgrade to the truck's Durable Object, joining `audience`. The header is set here,
 * replacing any the client sent, so a public socket can't claim to be a KDS.
 */
export function connectScreen(tenantId: string, request: Request, audience: Audience): Promise<Response> {
  const headers = new Headers(request.headers);
  headers.set(AUDIENCE_HEADER, audience);
  return hub(tenantId).fetch(new Request(request, { headers }));
}
