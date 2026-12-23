import { b64url, unb64url } from '~/server/crypto';

/**
 * The checks behind a passkey (WebAuthn), with Web Crypto only (D77). Pure: no database, so they are tested on their own.
 * No attestation: we don't ask what make of device it is. The person must be verified (fingerprint, face or device PIN),
 * so a passkey alone is two factors: the device and the person.
 */

export const ES256 = -7;
export const RS256 = -257;

export class PasskeyRefused extends Error {}

/** What the browser sends, each part base64url. */
export interface NewPasskey {
  id: string;
  clientData: string;
  authenticatorData: string;
  publicKey: string;
  algorithm: number;
}
export interface PasskeyAnswer {
  id: string;
  clientData: string;
  authenticatorData: string;
  signature: string;
}
/** What we asked for: this challenge, at this address. */
export interface Asked {
  challenge: string;
  origin: string;
  host: string;
}

const USER_PRESENT = 0x01;
const USER_VERIFIED = 0x04;
const HAS_CREDENTIAL = 0x40;

const sha256 = async (data: Uint8Array<ArrayBuffer>) => new Uint8Array(await crypto.subtle.digest('SHA-256', data));
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

/** The challenge a browser is answering, to look up before anything else is checked. */
export function challengeOf(clientData: string): string | null {
  try {
    const c = JSON.parse(new TextDecoder().decode(unb64url(clientData))) as { challenge?: unknown };
    return typeof c.challenge === 'string' ? c.challenge : null;
  } catch {
    return null;
  }
}

/** Checks everything but the key itself; returns the authenticator's bytes. */
async function checkAnswer(type: 'webauthn.create' | 'webauthn.get', sent: { clientData: string; authenticatorData: string }, asked: Asked): Promise<Uint8Array<ArrayBuffer>> {
  const c = JSON.parse(new TextDecoder().decode(unb64url(sent.clientData))) as Record<string, unknown>;
  if (c.type !== type) throw new PasskeyRefused('wrong type');
  if (c.challenge !== asked.challenge) throw new PasskeyRefused('wrong challenge');
  if (c.origin !== asked.origin || c.crossOrigin === true) throw new PasskeyRefused('wrong address');
  const auth = unb64url(sent.authenticatorData);
  if (auth.length < 37) throw new PasskeyRefused('too short');
  if (!same(auth.slice(0, 32), await sha256(new TextEncoder().encode(asked.host)))) throw new PasskeyRefused('wrong host');
  const flags = auth[32]!;
  if (!(flags & USER_PRESENT) || !(flags & USER_VERIFIED)) throw new PasskeyRefused('person not verified');
  return auth;
}

const signCount = (auth: Uint8Array) => new DataView(auth.buffer, auth.byteOffset).getUint32(33);

function importKey(publicKey: string, algorithm: number): Promise<CryptoKey> {
  const how = algorithm === ES256 ? { name: 'ECDSA', namedCurve: 'P-256' } : algorithm === RS256 ? { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' } : null;
  if (!how) throw new PasskeyRefused('unknown kind of key');
  return crypto.subtle.importKey('spki', unb64url(publicKey), how, false, ['verify']);
}

/** A new passkey: made for this challenge, here, by a verified person, with a key we can use. */
export async function checkNewPasskey(sent: NewPasskey, asked: Asked): Promise<{ signCount: number }> {
  const auth = await checkAnswer('webauthn.create', sent, asked);
  if (!(auth[32]! & HAS_CREDENTIAL) || auth.length < 55) throw new PasskeyRefused('no passkey in it');
  const length = new DataView(auth.buffer, auth.byteOffset).getUint16(53);
  if (b64url(auth.slice(55, 55 + length)) !== sent.id) throw new PasskeyRefused('wrong id');
  await importKey(sent.publicKey, sent.algorithm);
  return { signCount: signCount(auth) };
}

/** A sign-in: signed by the passkey's own key. A counter that hasn't moved on means a copy (synced ones stay at 0). */
export async function checkPasskeyAnswer(sent: PasskeyAnswer, asked: Asked, stored: { publicKey: string; algorithm: number; signCount: number }): Promise<{ signCount: number }> {
  const auth = await checkAnswer('webauthn.get', sent, asked);
  const key = await importKey(stored.publicKey, stored.algorithm);
  const signed = new Uint8Array([...auth, ...(await sha256(unb64url(sent.clientData)))]);
  const signature = unb64url(sent.signature);
  const ok =
    stored.algorithm === ES256
      ? await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, rawSignature(signature), signed)
      : await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, signed);
  if (!ok) throw new PasskeyRefused('wrong signature');
  const now = signCount(auth);
  if ((now > 0 || stored.signCount > 0) && now <= stored.signCount) throw new PasskeyRefused('counter went back');
  return { signCount: now };
}

/** Passkeys sign in DER (two numbers, each with a length); Web Crypto wants them as 32 bytes each. */
export function rawSignature(der: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(64);
  let at = 2;
  if (der[0] !== 0x30 || der[1] !== der.length - 2) throw new PasskeyRefused('unreadable signature');
  for (const end of [32, 64]) {
    const length = der[at + 1];
    if (der[at] !== 0x02 || !length || at + 2 + length > der.length) throw new PasskeyRefused('unreadable signature');
    let n = der.slice(at + 2, at + 2 + length);
    while (n.length > 32 && n[0] === 0) n = n.slice(1);
    if (n.length > 32) throw new PasskeyRefused('unreadable signature');
    out.set(n, end - n.length);
    at += 2 + length;
  }
  if (at !== der.length) throw new PasskeyRefused('unreadable signature');
  return out;
}
