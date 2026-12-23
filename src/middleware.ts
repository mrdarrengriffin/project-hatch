import type { APIContext, MiddlewareNext } from 'astro';
import { defineMiddleware } from 'astro:middleware';
import { CONSOLE_SESSION_MS, loadPlatformUser, signedInLately, loadSessionUser } from '~/server/auth/auth';
import { canAccess, isApiPath, isKdsPath, ruleFor } from '~/server/auth/guard';
import { consoleNeedsSignIn, consolePage, isConsolePath } from '~/modules/console/routing';
import { CONSOLE_SLUG, DEV_FALLBACK_TENANT, hiddenFromSearch, PLATFORM_SLUG } from '~/server/config';
import { ctxForTenant } from '~/server/context';
import { getDb, type Db } from '~/server/db';
import { reportProblem } from '~/modules/problems/service';
import { findTenantBySlug, tenantSlugFromHost } from '~/modules/tenancy/service';
import { DEVICE_COOKIE, deviceByToken, touchDevice } from '~/modules/devices/service';
import { getSettings } from '~/modules/settings/service';
import { accessSettings } from '~/modules/settings/groups';
import { isLocked } from '~/modules/staff/service';
import { isDetailed, log, updateLogScope, withLogScope } from '~/server/log';
import { areaFor, isRoutineFile, requestIdFrom, safePath } from '~/modules/logs/rules';

/** Runs the request; one that crashes is kept as a problem for the Console's health board (issue #12), then rethrown. */
async function kept(next: MiddlewareNext, db: Db, tenantId: string | null, request: Request): Promise<Response> {
  try {
    return await next();
  } catch (err) {
    await reportProblem(db, tenantId, 'error', `${request.method} ${safePath(new URL(request.url).pathname)} failed`, err);
    throw err;
  }
}

/** What a locked KDS may still reach: its own page (which shows the lock screen) and the unlock call. */
const UNLOCKING = new Set(['/kds', '/api/kds/unlock']);

/** Pages with orders or business details: never kept by a browser or a cache in between (D75). */
const PRIVATE_PAGE = /^\/(admin|kds|console|order)(\/|$)/;

/** What every response tells browsers (D75): trust its stated type, and tell other sites no more than our address. */
function safeHeaders(path: string, sent: Headers): Record<string, string> {
  const page = sent.get('content-type')?.startsWith('text/html');
  return {
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    ...(page && !sent.has('cache-control') && PRIVATE_PAGE.test(path) ? { 'cache-control': 'private, no-store' } : {}),
  };
}

/**
 * Every request runs in its own log scope (#41): lines logged anywhere while it runs carry its id, business, area and
 * who is acting, and the request id goes back as `x-request-id`.
 */
export const onRequest = defineMiddleware((context, next) => {
  const requestId = requestIdFrom(context.request.headers);
  const path = context.url.pathname;
  // The test site (#43) turns crawlers away on every address.
  if (path === '/robots.txt' && hiddenFromSearch()) return new Response('User-agent: *\nDisallow: /\n');
  const scope = { requestId, tenantId: null, area: areaFor(path), source: `${context.request.method} ${safePath(path)}`, actor: null, detailed: false };
  const started = Date.now();
  return withLogScope(scope, async () => {
    const res = await handle(context, next);
    // With detailed logging on, every request is a line: what each screen was doing, and how long it took.
    if (isDetailed() && !isRoutineFile(path)) log.info(`${res.status} in ${Date.now() - started} ms`);
    try {
      res.headers.set('x-request-id', requestId);
      for (const [name, value] of Object.entries(safeHeaders(path, res.headers))) res.headers.set(name, value);
      if (hiddenFromSearch()) res.headers.set('x-robots-tag', 'noindex, nofollow');
    } catch {
      // Some responses (redirects made with Response.redirect) can't be changed; the id is in the log anyway.
    }
    return res;
  });
});

async function handle(context: APIContext, next: MiddlewareNext): Promise<Response> {
  const db = getDb();
  const slug = tenantSlugFromHost(context.url.hostname, DEV_FALLBACK_TENANT);
  // The platform host (`auth.<domain>`) isn't a business: it only serves payment providers' OAuth returns and webhooks
  // (D49; /api/square/ is Square's old address), which find their business themselves (signed state, merchant id).
  // Nothing else is served there.
  if (slug === PLATFORM_SLUG) {
    return /^\/api\/(payments|square)\//.test(context.url.pathname) ? kept(next, db, null, context.request) : new Response('Not found', { status: 404 });
  }
  // The Console (`console.<domain>`, issue #12): platform users only, no business. Its pages have no `locals.tenant`.
  if (slug === CONSOLE_SLUG) {
    const page = consolePage(context.url.pathname);
    updateLogScope({ area: 'console' });
    // Assets pass through; actions aren't served here yet (theirs all act on a business).
    if (!page) return context.url.pathname.startsWith('/_actions/') ? new Response('Not found', { status: 404 }) : next();
    const userId = await context.session?.get('userId');
    context.locals.user = userId && (await signedInLately(context.session, CONSOLE_SESSION_MS)) ? await loadPlatformUser(db, userId, await context.session?.get('epoch')) : null;
    if (context.locals.user) updateLogScope({ actor: `platform:${context.locals.user.id}` });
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
  updateLogScope({ tenantId: tenant.id, detailed: !!tenant.detailedLogsUntil && tenant.detailedLogsUntil.getTime() > Date.now() });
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
  // A platform user's support visit (issue #12): which business, and since when. Same session, no extra KV read.
  const support = userId
    ? { tenantId: await context.session?.get('supportTenantId'), since: await context.session?.get('supportSince') }
    : undefined;
  context.locals.user = userId ? await loadSessionUser(db, tenant.id, userId, accessOf, support, await context.session?.get('epoch')) : null;
  const actingDevice = context.locals.device;
  updateLogScope({
    actor: context.locals.user ? `user:${context.locals.user.id} (${context.locals.user.role})` : actingDevice ? `device:${actingDevice.id} (${actingDevice.kind})` : null,
  });

  if (!canAccess(path, { user: context.locals.user, kds: !!context.locals.device })) {
    const signedIn = !!context.locals.user;
    // The KDS pages: a screen that isn't paired (or was removed) goes to pairing, whoever is signed in.
    if (!isApiPath(path) && ruleFor(path)?.need === null) return context.redirect('/pair');
    if (isApiPath(path)) {
      // The KDS's own requests too: a screen removed while open is told it isn't paired, even in a browser that's
      // also signed in to the admin, so it goes to pairing at once instead of showing the old board until a refresh.
      const forbidden = signedIn && ruleFor(path)?.need !== null;
      return Response.json({ error: forbidden ? 'forbidden' : 'unauthorised' }, { status: forbidden ? 403 : 401 });
    }
    if (signedIn) return new Response('You do not have access to this page.', { status: 403 });
    return context.redirect(`/login?next=${encodeURIComponent(path + context.url.search)}`);
  }

  // A KDS with a screen PIN shows only its lock screen until someone unlocks it (D43).
  const device = context.locals.device;
  // Any page can be posted an action (`?_action=`), so its own page is only for looking at (D75).
  const unlocking = UNLOCKING.has(path) && !context.url.searchParams.has('_action');
  if (device && !unlocking && isLocked(device, (await accessOf()).kdsPinHash)) {
    return isApiPath(path) || context.request.method !== 'GET' ? Response.json({ error: 'locked' }, { status: 423 }) : context.redirect('/kds');
  }
  return kept(next, db, tenant.id, context.request);
}
