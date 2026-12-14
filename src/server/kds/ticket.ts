import { env } from 'cloudflare:workers';

/** KV's minimum expiry; the KDS uses the ticket within a second or two. */
const TICKET_TTL_SECONDS = 60;
const key = (ticket: string) => `kds-ticket:${ticket}`;

/** Issued to a signed-in KDS page; lets it open the truck's WebSocket once. */
export async function issueKdsTicket(tenantId: string): Promise<string> {
  const ticket = crypto.randomUUID();
  await env.SESSION.put(key(ticket), tenantId, { expirationTtl: TICKET_TTL_SECONDS });
  return ticket;
}

/** True if the ticket was issued for this truck. Single use: it is deleted on the first check. */
export async function redeemKdsTicket(ticket: string | null, tenantId: string): Promise<boolean> {
  if (!ticket || !/^[0-9a-f-]{36}$/.test(ticket)) return false;
  const issuedFor = await env.SESSION.get(key(ticket));
  if (issuedFor === null) return false;
  await env.SESSION.delete(key(ticket));
  return issuedFor === tenantId;
}
