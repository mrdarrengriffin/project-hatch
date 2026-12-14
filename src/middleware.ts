import { defineMiddleware } from 'astro:middleware';
import { DEV_FALLBACK_TENANT } from './server/config';
import { getDb } from './server/db';
import { findTenantBySlug, tenantSlugFromHost } from './server/tenant';

export const onRequest = defineMiddleware(async (context, next) => {
  const slug = tenantSlugFromHost(context.url.hostname, DEV_FALLBACK_TENANT);
  const tenant = slug ? await findTenantBySlug(getDb(), slug) : null;
  if (!tenant) return new Response('Unknown truck', { status: 404 });
  context.locals.tenant = tenant;
  return next();
});
