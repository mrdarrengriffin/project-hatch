import { b64url } from '~/server/crypto';

/** A pretend phone or laptop for tests (D77): makes real keys and signs like a passkey does. */
export async function testAuthenticator(host: string, origin = `https://${host}`) {
  const { publicKey, privateKey } = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const rawId = crypto.getRandomValues(new Uint8Array(16));
  const enc = new TextEncoder();
  const hash = async (d: Uint8Array<ArrayBuffer>) => new Uint8Array(await crypto.subtle.digest('SHA-256', d));
  const client = (type: string, challenge: string, from: string) => enc.encode(JSON.stringify({ type, challenge, origin: from, crossOrigin: false }));
  const auth = async (flags: number, count: number, rest: number[] = [], rp = host) =>
    new Uint8Array([...(await hash(enc.encode(rp))), flags, 0, 0, 0, count, ...rest]);
  /** Web Crypto signs as 32 + 32 bytes; passkeys send DER. */
  const der = (raw: Uint8Array) => {
    const int = (n: Uint8Array) => {
      let i = 0;
      while (i < 31 && n[i] === 0) i++;
      const v = [...n.slice(i)];
      if (v[0]! & 0x80) v.unshift(0);
      return [0x02, v.length, ...v];
    };
    const body = [...int(raw.slice(0, 32)), ...int(raw.slice(32))];
    return new Uint8Array([0x30, body.length, ...body]);
  };
  return {
    id: b64url(rawId),
    async create(challenge: string, how: { flags?: number; origin?: string } = {}) {
      return {
        id: b64url(rawId),
        clientData: b64url(client('webauthn.create', challenge, how.origin ?? origin)),
        authenticatorData: b64url(await auth(how.flags ?? 0x45, 0, [...new Array<number>(16).fill(0), 0, rawId.length, ...rawId])),
        publicKey: b64url(new Uint8Array(await crypto.subtle.exportKey('spki', publicKey))),
        algorithm: -7,
      };
    },
    async get(challenge: string, how: { flags?: number; origin?: string; count?: number; rp?: string } = {}) {
      const c = client('webauthn.get', challenge, how.origin ?? origin);
      const a = await auth(how.flags ?? 0x05, how.count ?? 0, [], how.rp);
      const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, new Uint8Array([...a, ...(await hash(c))])));
      return { id: b64url(rawId), clientData: b64url(c), authenticatorData: b64url(a), signature: b64url(der(raw)) };
    },
  };
}
