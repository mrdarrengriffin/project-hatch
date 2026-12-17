import { defineMiddleware } from 'astro:middleware';
import { loadSessionUser } from '~/server/auth/auth';
import { canAccess, isApiPath, isKdsPath, ruleFor } from '~/server/auth/guard';
import { DEV_FALLBACK_TENANT, PLATFORM_SLUG } from '~/server/config';
import { getDb } from '~/server/db';
import { findTenantBySlug, tenantSlugFromHost } from '~/modules/tenancy/service';
import { DEVICE_COOKIE, deviceByToken, touchDevice } from '~/modules/devices/service';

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
  const needsAuth = ruleFor(path) !== null;
  // A paired KDS screen (D43): its own cookie, only looked up on kitchen paths.
  const kds = isKdsPath(path) ? await deviceByToken(db, tenant.id, context.cookies.get(DEVICE_COOKIE)?.value) : null;
  context.locals.device = kds?.kind === 'kds' && kds.status === 'active' ? kds : null;
  if (context.locals.device) await touchDevice(db, context.locals.device);
  // Only touch the session (a KV read) where it matters: guarded paths, pages that show who is signed in, and
  // actions (public ones like checkout check roles themselves, e.g. a staff comp).
  const loadUser = needsAuth || !isApiPath(path) || path.startsWith('/_actions/');
  const userId = loadUser ? await context.session?.get('userId') : undefined;
  context.locals.user = userId ? await loadSessionUser(db, tenant.id, userId) : null;

  if (!canAccess(path, { role: context.locals.user?.role, kds: !!context.locals.device })) {
    const signedIn = !!context.locals.user;
    // The KDS pages: a screen that isn't paired (or was removed) goes to pairing, whoever is signed in.
    if (!isApiPath(path) && ruleFor(path)?.roles.length === 0) return context.redirect('/pair');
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
