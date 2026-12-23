import { describe, expect, it, vi } from 'vitest';
import { decryptSecret, encryptSecret, hmacBase64, safeEqual, signValue, verifyValue, randomDigits } from './crypto';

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
    // Always a different character: a fixed one is now and then what was there already.
    const at = sealed.length - 6;
    await expect(decryptSecret(sealed.slice(0, at) + (sealed[at] === 'A' ? 'B' : 'A') + sealed.slice(at + 1), key)).rejects.toThrow();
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

describe('randomDigits', () => {
  it('is always that many digits, and draws again rather than favour low codes', () => {
    for (let i = 0; i < 200; i++) expect(randomDigits(6)).toMatch(/^\d{6}$/);
    const draws = [2 ** 32 - 1, 42];
    const spy = vi.spyOn(crypto, 'getRandomValues').mockImplementation((a) => ((a as Uint32Array)[0] = draws.shift()!, a));
    expect(randomDigits(6)).toBe('000042');
    spy.mockRestore();
  });
});
