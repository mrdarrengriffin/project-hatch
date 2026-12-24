import { b64url, unb64url } from '~/server/crypto';

/**
 * Web push with Web Crypto alone (#59, D90): the message is encrypted so only the phone can read it (RFC 8291), and the
 * request signed so the phone makers know it's from the site the phone agreed to (RFC 8292).
 */
export interface PushKeys {
  publicKey: string;
  privateKey: JsonWebKey;
}
export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}
type Bytes = Uint8Array<ArrayBuffer>;

const enc = new TextEncoder();
const EC = { name: 'ECDH', namedCurve: 'P-256' } as const;
const SIGN = { name: 'ECDSA', namedCurve: 'P-256' } as const;

function join(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) out.set(p, at), (at += p.length);
  return out;
}

/** Only the phone makers' own push services: the address comes from a browser, and Hatch sends requests to it. */
export function isPushService(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  const at = (domain: string) => url.hostname === domain || url.hostname.endsWith(`.${domain}`);
  return url.protocol === 'https:' && !url.port && !url.username && (at('fcm.googleapis.com') || at('push.apple.com') || at('push.services.mozilla.com') || at('notify.windows.com'));
}

export async function newPushKeys(): Promise<PushKeys> {
  const pair = (await crypto.subtle.generateKey(SIGN, true, ['sign', 'verify'])) as CryptoKeyPair;
  return {
    publicKey: b64url(new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer)),
    privateKey: (await crypto.subtle.exportKey('jwk', pair.privateKey)) as JsonWebKey,
  };
}

async function hkdf(salt: Bytes, secret: Bytes, info: Bytes, bytes: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

/** The encrypted body. `fixed` is for the test against the standard's own example. */
export async function encryptPush(text: string, to: Pick<PushTarget, 'p256dh' | 'auth'>, fixed?: { pair: CryptoKeyPair; salt: Bytes }): Promise<Bytes> {
  const phone = unb64url(to.p256dh) as Bytes;
  const pair = fixed?.pair ?? ((await crypto.subtle.generateKey(EC, true, ['deriveBits'])) as CryptoKeyPair);
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const ours = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
  const phoneKey = await crypto.subtle.importKey('raw', phone, EC, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: phoneKey } as never, pair.privateKey, 256));
  const secret = await hkdf(unb64url(to.auth) as Bytes, shared, join(enc.encode('WebPush: info\0'), phone, ours), 32);
  const [key, iv] = await Promise.all([hkdf(salt, secret, join(enc.encode('Content-Encoding: aes128gcm\0')), 16), hkdf(salt, secret, join(enc.encode('Content-Encoding: nonce\0')), 12)]);
  const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
  // One record: the text, then 2 for "last one".
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, join(enc.encode(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, ours.length]), ours, sealed);
}

/** Who's sending, signed for one phone maker for 12 hours. */
export async function pushSignature(endpoint: string, contact: string, keys: PushKeys, now = Date.now()): Promise<string> {
  const part = (v: unknown) => b64url(enc.encode(JSON.stringify(v)));
  const claims = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: contact })}`;
  const key = await crypto.subtle.importKey('jwk', keys.privateKey, SIGN, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(claims));
  return `vapid t=${claims}.${b64url(new Uint8Array(sig))}, k=${keys.publicKey}`;
}

/** Send one. `gone`: the phone turned notifications off, so forget it. `seconds`: how long it's worth delivering late. */
export async function sendPush(to: PushTarget, message: unknown, keys: PushKeys, contact: string, seconds: number): Promise<'sent' | 'gone'> {
  if (!isPushService(to.endpoint)) return 'gone';
  const res = await fetch(to.endpoint, {
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(10_000),
    headers: {
      authorization: await pushSignature(to.endpoint, contact, keys),
      'content-encoding': 'aes128gcm',
      'content-type': 'application/octet-stream',
      ttl: String(Math.max(0, Math.round(seconds))),
      urgency: 'high',
    },
    body: await encryptPush(JSON.stringify(message), to),
  });
  if (res.status === 404 || res.status === 410) return 'gone';
  if (!res.ok) throw new Error(`The push service answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return 'sent';
}
