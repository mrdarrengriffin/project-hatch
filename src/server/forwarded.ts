/** Headers a proxy uses to say which address the visitor asked for. Anyone can send them. */
const CLAIMED_ADDRESS = ['forwarded', 'x-forwarded-host', 'x-forwarded-proto', 'x-forwarded-port', 'x-original-host', 'x-original-url', 'x-rewrite-url'];

/**
 * The request without any claim about its address (D74). The host picks the business or the Console, and Cloudflare
 * guards addresses by the real one, so only the request's own URL counts. Cloudflare calls the Worker directly: there
 * is no proxy in between to trust. (`astro dev` keeps them, for its tunnel.)
 */
export function withoutClaimedAddress(request: Request): Request {
  if (!CLAIMED_ADDRESS.some((h) => request.headers.has(h))) return request;
  const headers = new Headers(request.headers);
  for (const h of CLAIMED_ADDRESS) headers.delete(h);
  return new Request(request, { headers });
}
