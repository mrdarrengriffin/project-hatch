import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { mediaKey } from '../../server/media/images';

/** Menu photos from R2. Keys are random and never reused, so responses can be cached for good. */
export const GET: APIRoute = async ({ params, locals, request }) => {
  const key = mediaKey(locals.tenant.id, params.file ?? '');
  if (!key) return new Response('Not found', { status: 404 });
  const object = await env.MEDIA.get(key, { onlyIf: request.headers });
  if (!object) return new Response('Not found', { status: 404 });

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set('etag', object.httpEtag);
  headers.set('cache-control', 'public, max-age=31536000, immutable');
  headers.set('x-content-type-options', 'nosniff');
  // `onlyIf` matched an If-None-Match: R2 returns the object without a body.
  if (!('body' in object)) return new Response(null, { status: 304, headers });
  return new Response(object.body, { headers });
};
