/**
 * The Console (issue #12) is served from the root of `console.<domain>`; its pages live under `src/pages/console/`.
 * Business addresses never serve them.
 */
export const CONSOLE_PREFIX = '/console';

/** What anyone may open: the sign-in page, and signing in there with a passkey. Paths as seen in the address bar. */
const PUBLIC = new Set(['/login', '/passkeys/sign-in-options', '/passkeys/sign-in']);

export function isConsolePath(path: string): boolean {
  return path === CONSOLE_PREFIX || path.startsWith(`${CONSOLE_PREFIX}/`);
}

/**
 * The page a Console address is served by, or null for paths that aren't pages (`/_astro/` assets, `/_actions/`,
 * Vite's `/@` paths in dev). An address that already names a Console page is left alone.
 */
export function consolePage(path: string): string | null {
  if (path.startsWith('/_') || path.startsWith('/@')) return null;
  if (isConsolePath(path)) return path;
  return path === '/' ? CONSOLE_PREFIX : `${CONSOLE_PREFIX}${path}`;
}

/** Whether a Console page needs a signed-in platform user. */
export function consoleNeedsSignIn(page: string): boolean {
  return !PUBLIC.has(page.slice(CONSOLE_PREFIX.length));
}

/**
 * A business's own address, from the Console's: `console.<domain>` → `<slug>.<domain>`, keeping the scheme and port
 * (so `console.localhost:4380` → `demo.localhost:4380` in development).
 */
export function businessOrigin(consoleUrl: URL, slug: string): string {
  const [, ...rest] = consoleUrl.hostname.split('.');
  const port = consoleUrl.port ? `:${consoleUrl.port}` : '';
  return `${consoleUrl.protocol}//${[slug, ...rest].join('.')}${port}`;
}
