import { defineMiddleware } from 'astro:middleware';
import { loadSessionUser } from '~/server/auth/auth';
import { canAccess, isApiPath, requiredRoles } from '~/server/auth/guard';
import { DEV_FALLBACK_TENANT, PLATFORM_SLUG } from '~/server/config';
import { getDb } from '~/server/db';
import { findTenantBySlug, tenantSlugFromHost } from '~/modules/tenancy/service';

export const onRequest = defineMiddleware(async (context, next) => {
  const db = getDb();
  const slug = tenantSlugFromHost(context.url.hostname, DEV_FALLBACK_TENANT);
  // The platform host (`auth.<domain>`) isn't a business: it only serves Square's OAuth return and webhooks, which
  // find their business themselves (signed state, merchant id). Nothing else is served there.
  if (slug === PLATFORM_SLUG) {
    return context.url.pathname.startsWith('/api/square/') ? next() : new Response('Not found', { status: 404 });
  }
  const tenant = slug ? await findTenantBySlug(db, slug) : null;
  if (!tenant) return new Response('Unknown truck', { status: 404 });
  context.locals.tenant = tenant;

  const path = context.url.pathname;
  const needsAuth = requiredRoles(path) !== null;
  // Only touch the session (a KV read) where it matters: guarded paths, pages that show who is signed in, and
  // actions (public ones like checkout check roles themselves, e.g. a staff comp).
  const loadUser = needsAuth || !isApiPath(path) || path.startsWith('/_actions/');
  const userId = loadUser ? await context.session?.get('userId') : undefined;
  context.locals.user = userId ? await loadSessionUser(db, tenant.id, userId) : null;

  if (!canAccess(path, context.locals.user?.role)) {
    const signedIn = !!context.locals.user;
    if (isApiPath(path)) {
      return Response.json(
        { error: signedIn ? 'forbidden' : 'unauthorised' },
        { status: signedIn ? 403 : 401 },
      );
    }
    if (signedIn) return new Response('You do not have access to this page.', { status: 403 });
    return context.redirect(`/login?next=${encodeURIComponent(path + context.url.search)}`);
  }
  return next();
});
