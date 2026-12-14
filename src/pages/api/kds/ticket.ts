import type { APIRoute } from 'astro';
import { issueKdsTicket } from '../../../server/kds/ticket';

/** Staff only (middleware). The KDS swaps this for its WebSocket, which bypasses Astro's session handling. */
export const POST: APIRoute = async ({ locals }) =>
  Response.json({ ticket: await issueKdsTicket(locals.tenant.id) }, { headers: { 'Cache-Control': 'no-store' } });
