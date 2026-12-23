import { describe, expect, it } from 'vitest';
import { businessOrigin, consoleNeedsSignIn, consolePage, isConsolePath } from './routing';

describe('Console routing', () => {
  it('serves Console pages from the root of its address', () => {
    expect(consolePage('/')).toBe('/console');
    expect(consolePage('/businesses')).toBe('/console/businesses');
    expect(consolePage('/login')).toBe('/console/login');
  });

  it('leaves assets, actions and pages already named alone', () => {
    expect(consolePage('/_astro/app.css')).toBeNull();
    expect(consolePage('/_actions/x')).toBeNull();
    expect(consolePage('/@vite/client')).toBeNull();
    expect(consolePage('/console/businesses')).toBe('/console/businesses');
  });

  it('knows Console paths on whole segments', () => {
    expect(isConsolePath('/console')).toBe(true);
    expect(isConsolePath('/console/login')).toBe(true);
    expect(isConsolePath('/consoles')).toBe(false);
  });

  it('needs a signed-in platform user everywhere but the sign-in page', () => {
    expect(consoleNeedsSignIn('/console/login')).toBe(false);
    expect(consoleNeedsSignIn('/console')).toBe(true);
    expect(consoleNeedsSignIn('/console/businesses')).toBe(true);
    expect(consoleNeedsSignIn('/console/login/x')).toBe(true);
    expect(consoleNeedsSignIn('/console/passkeys/sign-in')).toBe(false);
    expect(consoleNeedsSignIn('/console/passkeys/add')).toBe(true);
  });

  it('works out a business address from the Console address', () => {
    expect(businessOrigin(new URL('https://console.example.com/businesses'), 'tacos')).toBe('https://tacos.example.com');
    expect(businessOrigin(new URL('http://console.localhost:4380/x'), 'demo')).toBe('http://demo.localhost:4380');
  });
});
