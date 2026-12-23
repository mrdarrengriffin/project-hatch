import { describe, expect, it, vi } from 'vitest';
import type { Ctx } from '~/server/context';

const KEY = btoa('0123456789abcdef0123456789abcdef');
vi.mock('~/server/config', async (real) => ({ ...(await real<typeof import('~/server/config')>()), providerTokenKey: () => KEY }));

const { signValue } = await import('~/server/crypto');
const { finishConnect, returnToBusiness } = await import('./connections');

const link = async (over = {}) =>
  new URLSearchParams({ code: 'abc', state: await signValue({ t: 't1', o: 'https://tacos.example.com', b: 'b1', p: 'square', e: 'sandbox', u: 'owner-1', x: Date.now() + 60_000, ...over }, KEY) });
const ctx = (tenantId: string, userId: string | null) => ({ tenantId, user: userId && { id: userId }, db: null }) as unknown as Ctx;

describe('connecting a card provider (D75)', () => {
  it('sends the owner, code and all, to the address of the business that started it', async () => {
    const to = new URL(await returnToBusiness('square', await link()));
    expect(to.origin + to.pathname).toBe('https://tacos.example.com/admin/settings/payments/connect/square/finish');
    expect(to.searchParams.get('code')).toBe('abc');
  });

  it('refuses anyone but the person who started it, before asking the provider', async () => {
    for (const c of [ctx('t1', 'owner-2'), ctx('t1', null), ctx('t2', 'owner-1')]) await expect(finishConnect(c, 'square', await link())).rejects.toThrow(/Someone else started/);
    await expect(finishConnect(ctx('t1', null), 'square', await link({ u: null }))).rejects.toThrow(/Someone else started/);
  });

  it('refuses an old link', async () => {
    await expect(returnToBusiness('square', await link({ x: Date.now() - 1 }))).rejects.toThrow(/expired/);
  });
});
