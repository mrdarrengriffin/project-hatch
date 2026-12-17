import { env } from 'cloudflare:workers';
import { randomToken } from '~/server/crypto';

/**
 * Support access (issue #12, D46): a platform user opens a business's admin from the Console. The Console makes a
 * one-time ticket in KV (like the KDS's, `src/modules/live/ticket.ts`); the business's address swaps it for a session.
 * No record of the visit is kept (the owner's call, 2026-12-17).
 */

/** KV's minimum expiry; the browser follows the redirect straight away. */
const TICKET_TTL_SECONDS = 60;
const key = (ticket: string) => `support-ticket:${ticket}`;

export async function issueSupportTicket(tenantId: string, userId: string): Promise<string> {
  const ticket = randomToken();
  await env.SESSION.put(key(ticket), JSON.stringify({ tenantId, userId }), { expirationTtl: TICKET_TTL_SECONDS });
  return ticket;
}

/** The platform user the ticket was issued to, if it was for this business. Single use: deleted on the first check. */
export async function redeemSupportTicket(ticket: string, tenantId: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(ticket)) return null;
  const stored = await env.SESSION.get(key(ticket));
  if (stored === null) return null;
  await env.SESSION.delete(key(ticket));
  const issued = JSON.parse(stored) as { tenantId: string; userId: string };
  return issued.tenantId === tenantId ? issued.userId : null;
}
