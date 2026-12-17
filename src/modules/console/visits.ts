/** Rules for support visits (issue #12): how long the hand-over link and a visit last, and what counts as a change. */

/** The Console's link into a business works this long, once. */
export const HANDOFF_SECONDS = 60;
/** A visit ends by itself after this long, even if nobody presses Leave. */
export const VISIT_HOURS = 4;

export interface VisitTimes {
  startedAt: Date | null;
  endedAt: Date | null;
}

/** Whether a visit still lets its platform user into the business. */
export function visitIsOpen(v: VisitTimes, now = Date.now()): boolean {
  return !!v.startedAt && !v.endedAt && now - v.startedAt.getTime() < VISIT_HOURS * 60 * 60 * 1000;
}

/** How the Console describes a visit's state. */
export function visitState(v: VisitTimes, now = Date.now()): 'waiting' | 'open' | 'ended' {
  if (!v.startedAt) return 'waiting';
  return visitIsOpen(v, now) ? 'open' : 'ended';
}

/**
 * What a request changes, for the visit's log: the action's name (`/_actions/menu.saveItem`, or a form posted to a
 * page with `?_action=menu.saveItem`), else the page a plain form was posted to. Null for requests that only read.
 */
export function describeChange(method: string, url: URL): string | null {
  if (['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase())) return null;
  if (url.pathname.startsWith('/_actions/')) return url.pathname.slice('/_actions/'.length);
  return url.searchParams.get('_action') ?? url.pathname;
}

/** The Console's address from a business's: `<slug>.<domain>` → `console.<domain>`, keeping the scheme and port. */
export function consoleOrigin(businessUrl: URL, consoleSlug: string): string {
  const [, ...rest] = businessUrl.hostname.split('.');
  // On bare `localhost` (the dev fallback business) there is no first label to swap.
  const labels = rest.length ? [consoleSlug, ...rest] : [consoleSlug, businessUrl.hostname];
  const port = businessUrl.port ? `:${businessUrl.port}` : '';
  return `${businessUrl.protocol}//${labels.join('.')}${port}`;
}
