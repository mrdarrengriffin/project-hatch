/** Rules for support access (issue #12): opening a business's admin from the Console. Nothing about a visit is kept. */

/** A visit ends by itself after this long, even if nobody presses Leave. */
export const VISIT_HOURS = 4;

/** Whether a support session started at `since` (ms) still lets its platform user into the business. */
export function supportIsOpen(since: number | undefined, now = Date.now()): boolean {
  return typeof since === 'number' && since <= now && now - since < VISIT_HOURS * 60 * 60 * 1000;
}

/** The Console's address from a business's: `<slug>.<domain>` → `console.<domain>`, keeping the scheme and port. */
export function consoleOrigin(businessUrl: URL, consoleSlug: string): string {
  const [, ...rest] = businessUrl.hostname.split('.');
  // On bare `localhost` (the dev fallback business) there is no first label to swap.
  const labels = rest.length ? [consoleSlug, ...rest] : [consoleSlug, businessUrl.hostname];
  const port = businessUrl.port ? `:${businessUrl.port}` : '';
  return `${businessUrl.protocol}//${labels.join('.')}${port}`;
}
