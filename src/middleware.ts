import { defineMiddleware } from 'astro:middleware';
import { loadPlatformUser, loadSessionUser } from '~/server/auth/auth';
import { canAccess, isApiPath, isKdsPath, ruleFor } from '~/server/auth/guard';
import { consoleNeedsSignIn, consolePage, isConsolePath } from '~/modules/console/routing';
import { recordSupportChange } from '~/modules/console/support';
import { describeChange } from '~/modules/console/visits';
import { CONSOLE_SLUG, DEV_FALLBACK_TENANT, PLATFORM_SLUG } from '~/server/config';
import { ctxForTenant } from '~/server/context';
import { getDb } from '~/server/db';
import { findTenantBySlug, tenantSlugFromHost } from '~/modules/tenancy/service';
import { DEVICE_COOKIE, deviceByToken, touchDevice } from '~/modules/devices/service';
import { getSettings } from '~/modules/settings/service';
import { accessSettings } from '~/modules/settings/groups';
import { isLocked } from '~/modules/staff/service';

/** Leaving a support visit isn't a change to the business. */
const SUPPORT_UNLOGGED = new Set(['/support/leave', '/logout']);

/** What a locked KDS may still reach: its own page (which shows the lock screen) and the unlock call. */
const UNLOCKING = new Set(['/kds', '/api/kds/unlock']);

export const onRequest = defineMiddleware(async (context, next) => {
  const db = getDb();
  const slug = tenantSlugFromHost(context.url.hostname, DEV_FALLBACK_TENANT);
  // The platform host (`auth.<domain>`) isn't a business: it only serves Square's OAuth return and webhooks, which
  // find their business themselves (signed state, merchant id). Nothing else is served there.
  if (slug === PLATFORM_SLUG) {
    return context.url.pathname.startsWith('/api/square/') ? next() : new Response('Not found', { status: 404 });
  }
  // The Console (`console.<domain>`, issue #12): platform users only, no business. Its pages have no `locals.tenant`.
  if (slug === CONSOLE_SLUG) {
    const page = consolePage(context.url.pathname);
    // Assets pass through; actions aren't served here yet (theirs all act on a business).
    if (!page) return context.url.pathname.startsWith('/_actions/') ? new Response('Not found', { status: 404 }) : next();
    const userId = await context.session?.get('userId');
    context.locals.user = userId ? await loadPlatformUser(db, userId) : null;
    context.locals.device = null;
    if (!context.locals.user && consoleNeedsSignIn(page)) {
      return context.redirect(`/login?next=${encodeURIComponent(context.url.pathname + context.url.search)}`);
    }
    return next(page + context.url.search);
  }
  if (isConsolePath(context.url.pathname)) return new Response('Not found', { status: 404 });
  const tenant = slug ? await findTenantBySlug(db, slug) : null;
  if (!tenant) return new Response('Unknown truck', { status: 404 });
  context.locals.tenant = tenant;
  // Staff and access (D43): what managers and staff may do, and the KDS's screen PIN. Read once, when needed.
  let access: ReturnType<typeof getSettings<typeof accessSettings>> | undefined;
  const accessOf = () => (access ??= getSettings(ctxForTenant(db, tenant), accessSettings));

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
  const visitId = userId ? await context.session?.get('supportVisitId') : undefined;
  context.locals.user = userId ? await loadSessionUser(db, tenant.id, userId, accessOf, visitId) : null;

  if (!canAccess(path, { user: context.locals.user, kds: !!context.locals.device })) {
    const signedIn = !!context.locals.user;
    // The KDS pages: a screen that isn't paired (or was removed) goes to pairing, whoever is signed in.
    if (!isApiPath(path) && ruleFor(path)?.need === null) return context.redirect('/pair');
    if (isApiPath(path)) {
      return Response.json(
        { error: signedIn ? 'forbidden' : 'unauthorised' },
        { status: signedIn ? 403 : 401 },
      );
    }
    if (signedIn) return new Response('You do not have access to this page.', { status: 403 });
    return context.redirect(`/login?next=${encodeURIComponent(path + context.url.search)}`);
  }

  // A KDS with a screen PIN shows only its lock screen until someone unlocks it (D43).
  const device = context.locals.device;
  if (device && !UNLOCKING.has(path) && isLocked(device, (await accessOf()).kdsPinHash)) {
    return isApiPath(path) ? Response.json({ error: 'locked' }, { status: 423 }) : context.redirect('/kds');
  }
  // Support visits (issue #12): every change is logged for the Console, by action or page, never what was typed.
  const visit = context.locals.user?.supportVisitId;
  const change = visit && !SUPPORT_UNLOGGED.has(path) ? describeChange(context.request.method, context.url) : null;
  if (visit && change) await recordSupportChange(db, visit, change);
  return next();
});
