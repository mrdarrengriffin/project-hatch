/** The browser's half of passkeys (D77): ask it to make or use one, and pass what it says to `POST /passkeys/<step>`. */

const b64url = (buffer: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const bytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** Passkeys need a browser that has them and a secure address (https, or this machine). */
export const passkeysWork = () => isSecureContext && 'PublicKeyCredential' in window;

/** What to tell the person; null when they closed the browser's own box, which needs no telling. */
export function passkeyProblem(e: unknown): string | null {
  if (e instanceof DOMException) {
    if (e.name === 'NotAllowedError' || e.name === 'AbortError') return null;
    if (e.name === 'InvalidStateError') return 'This device already has a passkey here.';
    return 'This browser couldn’t use a passkey. Try another browser or device.';
  }
  return e instanceof TypeError ? 'No connection. Please try again.' : e instanceof Error ? e.message : 'Something went wrong. Please try again.';
}

async function ask<T>(step: string, body: unknown = {}): Promise<T> {
  const res = await fetch(`/passkeys/${step}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const said = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(said.error ?? 'Something went wrong. Please try again.');
  return said;
}

/** Signs in and returns where to go. */
export async function signInWithPasskey(next: string): Promise<string> {
  const { challenge, rpId } = await ask<{ challenge: string; rpId: string }>('sign-in-options');
  const found = (await navigator.credentials.get({ publicKey: { challenge: bytes(challenge), rpId, userVerification: 'required', timeout: 120_000 } })) as PublicKeyCredential;
  const said = found.response as AuthenticatorAssertionResponse;
  const answer = {
    id: b64url(found.rawId),
    clientData: b64url(said.clientDataJSON),
    authenticatorData: b64url(said.authenticatorData),
    signature: b64url(said.signature),
    next,
  };
  return (await ask<{ next: string }>('sign-in', answer)).next;
}

export async function addPasskey(name: string): Promise<void> {
  const o = await ask<{ challenge: string; rp: { id: string; name: string }; user: { id: string; name: string; displayName: string }; have: string[] }>('add-options');
  const made = (await navigator.credentials.create({
    publicKey: {
      challenge: bytes(o.challenge),
      rp: o.rp,
      user: { ...o.user, id: bytes(o.user.id) },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
      excludeCredentials: o.have.map((id) => ({ type: 'public-key' as const, id: bytes(id) })),
      attestation: 'none',
      timeout: 120_000,
    },
  })) as PublicKeyCredential;
  const said = made.response as AuthenticatorAttestationResponse;
  const publicKey = said.getPublicKey();
  if (!publicKey) throw new Error('This device’s kind of passkey isn’t supported. Try another.');
  await ask('add', {
    id: b64url(made.rawId),
    clientData: b64url(said.clientDataJSON),
    authenticatorData: b64url(said.getAuthenticatorData()),
    publicKey: b64url(publicKey),
    algorithm: said.getPublicKeyAlgorithm(),
    name,
  });
}

/** A name to start from, such as "Chrome on Windows". */
export function thisDevice(ua = navigator.userAgent): string {
  const has = (...pairs: [RegExp, string][]) => pairs.find(([r]) => r.test(ua))?.[1];
  const browser = has([/Edg\//, 'Edge'], [/Firefox|FxiOS/, 'Firefox'], [/SamsungBrowser/, 'Samsung Internet'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']);
  const system = has([/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Mac OS/, 'Mac'], [/Linux/, 'Linux']);
  return [browser, system].filter(Boolean).join(' on ') || 'Passkey';
}
