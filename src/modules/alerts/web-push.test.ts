import { afterEach, describe, expect, it, vi } from 'vitest';
import { b64url, unb64url } from '~/server/crypto';
import { encryptPush, isPushService, newPushKeys, pushSignature, sendPush } from './web-push';

const EC = { name: 'ECDH', namedCurve: 'P-256' };
const text = (b: Uint8Array) => new TextDecoder().decode(b);
afterEach(() => vi.unstubAllGlobals());

describe('web push (#59)', () => {
  it('encrypts exactly as the standard’s own example (RFC 8291, appendix A)', async () => {
    const x = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
    const raw = unb64url(x);
    const jwk = { kty: 'EC', crv: 'P-256', x: b64url(raw.slice(1, 33)), y: b64url(raw.slice(33)) };
    const pair = {
      publicKey: await crypto.subtle.importKey('jwk', jwk, EC, true, []),
      privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, EC, true, ['deriveBits']),
    };
    const sealed = await encryptPush(
      'When I grow up, I want to be a watermelon',
      { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
      { pair, salt: unb64url('DGv6ra1nlYgDCS1FRnbzlw') as Uint8Array<ArrayBuffer> },
    );
    expect(b64url(sealed)).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    );
  });

  it('signs for one phone maker, for half a day', async () => {
    const keys = await newPushKeys();
    const [, token, k] = /^vapid t=(.+), k=(.+)$/.exec(await pushSignature('https://web.push.apple.com/abc', 'https://demo.example', keys, 0))!;
    expect(k).toBe(keys.publicKey);
    const [head, claims, sig] = token!.split('.');
    expect(JSON.parse(text(unb64url(claims!)))).toEqual({ aud: 'https://web.push.apple.com', exp: 43_200, sub: 'https://demo.example' });
    const key = await crypto.subtle.importKey('raw', unb64url(k!) as Uint8Array<ArrayBuffer>, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, unb64url(sig!) as Uint8Array<ArrayBuffer>, new TextEncoder().encode(`${head}.${claims}`))).toBe(true);
  });

  it('only ever sends to the phone makers', async () => {
    for (const ok of ['https://fcm.googleapis.com/fcm/send/x', 'https://web.push.apple.com/x', 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://db5p.notify.windows.com/w/?token=x']) expect(isPushService(ok), ok).toBe(true);
    for (const bad of ['http://fcm.googleapis.com/x', 'https://evilfcm.googleapis.com.example/x', 'https://notfcm-googleapis.com/x', 'https://localhost/x', 'https://fcm.googleapis.com:8443/x', 'https://a@fcm.googleapis.com/x', 'nonsense']) expect(isPushService(bad), bad).toBe(false);
    const fetched = vi.fn();
    vi.stubGlobal('fetch', fetched);
    expect(await sendPush({ endpoint: 'https://internal.example/x', p256dh: '', auth: '' }, {}, await newPushKeys(), 'https://demo.example', 60)).toBe('gone');
    expect(fetched).not.toHaveBeenCalled();
  });
});
