import { exports } from 'cloudflare:workers';
import type { TruckEvent } from './events';

function hub(tenantId: string) {
  return exports.TruckHub.getByName(tenantId);
}

/** Tell every KDS for this truck. Never throws: a failed broadcast must not fail a payment. */
export async function notifyTruck(tenantId: string, event: TruckEvent): Promise<void> {
  try {
    await hub(tenantId).broadcast(event);
  } catch (error) {
    console.error('KDS broadcast failed', { tenantId, event, error });
  }
}

/** Hand a KDS WebSocket upgrade to the truck's Durable Object. */
export function connectKds(tenantId: string, request: Request): Promise<Response> {
  return hub(tenantId).fetch(request);
}
