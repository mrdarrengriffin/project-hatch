import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret, hmacBase64, safeEqual, signValue, verifyValue } from './crypto';

const key = btoa(String.fromCharCode(...new Uint8Array(32).map((_, i) => i)));

describe('crypto', () => {
  it('encrypts and decrypts, with a fresh IV each time', async () => {
    const a = await encryptSecret('EAAA-token', key);
    const b = await encryptSecret('EAAA-token', key);
    expect(a).not.toBe(b);
    expect(a.startsWith('v1.')).toBe(true);
    expect(await decryptSecret(a, key)).toBe('EAAA-token');
  });
  it('refuses a tampered secret or the wrong key', async () => {
    const sealed = await encryptSecret('secret', key);
    await expect(decryptSecret(sealed.slice(0, -2) + 'AA', key)).rejects.toThrow();
    const other = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
    await expect(decryptSecret(sealed, other)).rejects.toThrow();
  });
  it('rejects keys that are not 32 bytes', async () => {
    await expect(encryptSecret('x', btoa('short'))).rejects.toThrow('32 bytes');
  });
  it('signs values and spots tampering', async () => {
    const signed = await signValue({ brandId: 'b1', exp: 123 }, 'k');
    expect(await verifyValue(signed, 'k')).toEqual({ brandId: 'b1', exp: 123 });
    expect(await verifyValue(signed, 'other')).toBeNull();
    const [p, s] = signed.split('.');
    expect(await verifyValue(`${p}x.${s}`, 'k')).toBeNull();
  });
  it('computes HMAC-SHA256 in base64 (RFC 4231 test case 2)', async () => {
    // 5bdcc146...64ec3843 in hex.
    expect(await hmacBase64('Jefe', 'what do ya want for nothing?')).toBe('W9zBRr9gdU5qBCQmCJV1x1oAPwidJzmDnexYuWTsOEM=');
  });
  it('compares in constant time', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'ab')).toBe(false);
  });
});
