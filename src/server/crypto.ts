/**
 * Small Web Crypto helpers: encrypting secrets stored in D1 (AES-GCM) and signing short-lived values that pass
 * through the browser (HMAC-SHA256). Keys are base64; nothing here is stored in the database.
 */

const enc = new TextEncoder();
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const b64url = (bytes: Uint8Array) => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64url = (s: string) => unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));

async function aesKey(base64Key: string): Promise<CryptoKey> {
  const raw = unb64(base64Key);
  if (raw.length !== 32) throw new Error('The encryption key must be 32 bytes (openssl rand -base64 32).');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** "v1.<iv>.<ciphertext>", both base64url. */
export async function encryptSecret(plain: string, base64Key: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(base64Key), enc.encode(plain)));
  return `v1.${b64url(iv)}.${b64url(ct)}`;
}

export async function decryptSecret(sealed: string, base64Key: string): Promise<string> {
  const [v, iv, ct] = sealed.split('.');
  if (v !== 'v1' || !iv || !ct) throw new Error('Unreadable secret');
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64url(iv) }, await aesKey(base64Key), unb64url(ct));
  return new TextDecoder().decode(plain);
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

/** Base64 HMAC-SHA256 of `message` (Square signs webhooks this way). */
export async function hmacBase64(secret: string, message: string): Promise<string> {
  return b64(new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(message))));
}

/** Compare without leaking where two strings first differ. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** A JSON value signed so it can round-trip through a browser (e.g. OAuth `state`): "<payload>.<signature>". */
export async function signValue(value: unknown, secret: string): Promise<string> {
  const payload = b64url(enc.encode(JSON.stringify(value)));
  const sig = b64url(new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(payload))));
  return `${payload}.${sig}`;
}

export async function verifyValue<T>(signed: string, secret: string): Promise<T | null> {
  const [payload, sig] = signed.split('.');
  if (!payload || !sig) return null;
  const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), unb64url(sig), enc.encode(payload));
  return ok ? (JSON.parse(new TextDecoder().decode(unb64url(payload))) as T) : null;
}

/** A random token for a one-time link (32 bytes, base64url). */
export function randomToken(): string {
  return b64url(crypto.getRandomValues(new Uint8Array(32)));
}

/** What the database keeps instead of a one-time link's token: SHA-256, base64url. */
export async function tokenHash(token: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(token))));
}

/** A random code of this many digits, every one equally likely (a plain remainder would favour the low ones). */
export function randomDigits(digits: number): string {
  const codes = 10 ** digits;
  const fair = Math.floor(2 ** 32 / codes) * codes;
  for (;;) {
    const n = crypto.getRandomValues(new Uint32Array(1))[0]!;
    if (n < fair) return String(n % codes).padStart(digits, '0');
  }
}
