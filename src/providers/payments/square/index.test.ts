import { describe, expect, it, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({ env: { SQUARE_SANDBOX_APPLICATION_ID: 'app', SQUARE_SANDBOX_APPLICATION_SECRET: 'secret', SQUARE_SANDBOX_WEBHOOK_SIGNATURE_KEY: 'sig-key' } }));

const { square } = await import('./index');
const { hmacBase64 } = await import('~/server/crypto');

const url = new URL('https://auth.example.test/api/payments/square/webhook');

async function deliver(event: object, signature?: string) {
  const body = JSON.stringify(event);
  const sig = signature ?? (await hmacBase64('sig-key', url.toString() + body));
  return square.webhook!({ url, body, headers: new Headers({ 'x-square-hmacsha256-signature': sig }) });
}

describe('Square as a payment provider (D49)', () => {
  it('declares a full card machine: sends the amount, webhook result, cancel, tips, health, API refunds', () => {
    expect(square.capabilities.cardMachines).toEqual({ level: 'full', pairing: 'code', cancel: true, tipping: true, health: true });
    expect(square.capabilities.refunds).toBe('api');
  });

  it('ignores a webhook whose signature does not match', async () => {
    expect(await deliver({ type: 'refund.updated' }, 'forged')).toBeNull();
  });

  it("turns Square's events into Hatch's", async () => {
    expect(await deliver({ type: 'terminal.checkout.updated', data: { object: { checkout: { id: 'c1', status: 'COMPLETED', payment_ids: ['p1'] } } } })).toEqual({
      type: 'checkout',
      checkout: { id: 'c1', status: 'completed', paymentId: 'p1' },
    });
    expect(await deliver({ type: 'terminal.checkout.updated', data: { object: { checkout: { id: 'c2', status: 'CANCELED' } } } })).toEqual({
      type: 'checkout',
      checkout: { id: 'c2', status: 'cancelled' },
    });
    expect(await deliver({ type: 'terminal.checkout.updated', data: { object: { checkout: { id: 'c3', status: 'IN_PROGRESS' } } } })).toEqual({
      type: 'checkout',
      checkout: { id: 'c3', status: 'pending' },
    });
    expect(await deliver({ type: 'refund.updated', data: { object: { refund: { id: 'r1', status: 'REJECTED' } } } })).toEqual({
      type: 'refund',
      refund: { id: 'r1', status: 'failed', rejected: true },
    });
    expect(await deliver({ type: 'device.code.paired', data: { object: { device_code: { id: 'dc1', device_id: 'd1' } } } })).toEqual({ type: 'paired', codeId: 'dc1', deviceId: 'd1' });
    expect(await deliver({ type: 'oauth.authorization.revoked', merchant_id: 'm1' })).toEqual({ type: 'revoked', accountId: 'm1' });
    expect(await deliver({ type: 'catalog.version.updated', event_id: 'e1' })).toEqual({ type: 'ignored', name: 'catalog.version.updated e1' });
  });
});
