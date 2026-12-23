import { describe, expect, it } from 'vitest';
import { testAuthenticator } from '~/test/passkey';
import { b64url } from '~/server/crypto';
import { checkNewPasskey, checkPasskeyAnswer, RS256, rawSignature } from './webauthn';

const host = 'tacos.example.com';
const asked = { challenge: 'c'.repeat(43), origin: `https://${host}`, host };
const why = (p: Promise<unknown>) => p.then(() => 'accepted', (e: Error) => e.message);

describe('passkey checks (D77)', () => {
  it('accepts a real passkey, made and then used', async () => {
    const phone = await testAuthenticator(host);
    const made = await phone.create(asked.challenge);
    expect(await checkNewPasskey(made, asked)).toEqual({ signCount: 0 });
    // Many times over: DER numbers vary in length.
    for (let i = 0; i < 40; i++) expect(await why(checkPasskeyAnswer(await phone.get(asked.challenge), asked, { ...made, signCount: 0 }))).toBe('accepted');
  });

  it('refuses another site, challenge, host, person not verified, or key', async () => {
    const phone = await testAuthenticator(host);
    const stored = { ...(await phone.create(asked.challenge)), signCount: 0 };
    const use = async (how: Parameters<typeof phone.get>[1], challenge = asked.challenge) => why(checkPasskeyAnswer(await phone.get(challenge, how), asked, stored));
    expect(await use({ origin: 'https://tacos.example.com.evil.example' })).toBe('wrong address');
    expect(await use({}, 'd'.repeat(43))).toBe('wrong challenge');
    expect(await use({ rp: 'example.com' })).toBe('wrong host');
    expect(await use({ flags: 0x01 })).toBe('person not verified');
    const other = await testAuthenticator(host);
    expect(await why(checkPasskeyAnswer(await other.get(asked.challenge), asked, stored))).toBe('wrong signature');
    expect(await why(checkPasskeyAnswer({ ...(await phone.get(asked.challenge)), ...{ authenticatorData: (await phone.get(asked.challenge, { count: 9 })).authenticatorData } }, asked, stored))).toBe('wrong signature');
    expect(await why(checkNewPasskey(await phone.create(asked.challenge, { flags: 0x41 }), asked))).toBe('person not verified');
    expect(await why(checkNewPasskey({ ...(await phone.create(asked.challenge)), id: other.id }, asked))).toBe('wrong id');
  });

  it('refuses a counter that stands still or goes back: a copied passkey', async () => {
    const key = await testAuthenticator(host);
    const made = await key.create(asked.challenge);
    const at = async (count: number, signCount: number) => why(checkPasskeyAnswer(await key.get(asked.challenge, { count }), asked, { ...made, signCount }));
    expect(await at(6, 5)).toBe('accepted');
    expect(await at(5, 5)).toBe('counter went back');
    expect(await at(0, 5)).toBe('counter went back');
  });

  it('accepts RSA keys too (Windows Hello)', async () => {
    const pair = (await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
    const sent = await (await testAuthenticator(host)).get(asked.challenge);
    const bytes = (s: string) => Uint8Array.from(Buffer.from(s, 'base64url'));
    const signed = new Uint8Array([...bytes(sent.authenticatorData), ...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(sent.clientData)))]);
    const signature = b64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, signed)));
    const publicKey = b64url(new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey)));
    expect(await why(checkPasskeyAnswer({ ...sent, signature }, asked, { publicKey, algorithm: RS256, signCount: 0 }))).toBe('accepted');
  });

  it('refuses signatures that aren’t two numbers', () => {
    for (const bad of [[], [0x30, 0], [0x30, 3, 2, 1, 1], [0x30, 6, 2, 1, 1, 2, 9, 1], [0x31, 6, 2, 1, 1, 2, 1, 1]]) expect(() => rawSignature(new Uint8Array(bad))).toThrow('unreadable signature');
  });
});
