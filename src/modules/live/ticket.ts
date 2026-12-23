import { env } from 'cloudflare:workers';

/** KV's minimum expiry; the KDS uses the ticket within a second or two. */
const TICKET_TTL_SECONDS = 60;
const key = (ticket: string) => `kds-ticket:${ticket}`;

/** Issued to a signed-in KDS page; lets it open the truck's WebSocket once. */
export async function issueKdsTicket(tenantId: string, deviceId: string): Promise<string> {
  const ticket = crypto.randomUUID();
  await env.SESSION.put(key(ticket), JSON.stringify({ tenantId, deviceId }), { expirationTtl: TICKET_TTL_SECONDS });
  return ticket;
}

/** The KDS this ticket was issued to, if it was for this truck. Single use: it is deleted on the first check. */
export async function redeemKdsTicket(ticket: string | null, tenantId: string): Promise<string | null> {
  if (!ticket || !/^[0-9a-f-]{36}$/.test(ticket)) return null;
  const issuedFor = await env.SESSION.get<{ tenantId: string; deviceId: string }>(key(ticket), 'json').catch(() => null);
  if (!issuedFor) return null;
  await env.SESSION.delete(key(ticket));
  return issuedFor.tenantId === tenantId ? issuedFor.deviceId : null;
}
