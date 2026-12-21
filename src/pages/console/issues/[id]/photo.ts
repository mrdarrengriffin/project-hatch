import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { getDb } from '~/server/db';
import { getIssue } from '~/modules/issues/service';

/** The photo sent with a reported issue: stored with the business's media, shown only in the Console. */
export const GET: APIRoute = async ({ url, params, locals }) => {
  if (!locals.user) return new Response('Sign in required', { status: 401 });
  // The Console's rewrite (console.<domain>/issues/… → /console/issues/…) leaves params empty, so read the address too.
  const id = params.id ?? url.pathname.match(/\/issues\/([0-9a-f-]{36})\/photo$/)?.[1] ?? '';
  const issue = await getIssue(getDb(), id);
  if (!issue?.photoKey) return new Response('Not found', { status: 404 });
  const obj = await env.MEDIA.get(issue.photoKey);
  if (!obj) return new Response('Not found', { status: 404 });
  return new Response(obj.body, { headers: { 'content-type': obj.httpMetadata?.contentType ?? 'image/jpeg', 'cache-control': 'private, max-age=3600' } });
};
