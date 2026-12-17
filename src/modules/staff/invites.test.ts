import { describe, expect, it } from 'vitest';
import { randomToken, tokenHash } from '~/server/crypto';
import { INVITE_DAYS, inviteLink, newOwnerInvite } from './invites';

describe('invites', () => {
  it('makes long random tokens that fit in a link', () => {
    const a = randomToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken()).not.toBe(a);
  });

  it('keeps only a hash of the token', async () => {
    const { token, row } = await newOwnerInvite('t1', { name: ' Ash ', email: ' ASH@Example.test ' }, 0);
    expect(row.tokenHash).toBe(await tokenHash(token));
    expect(row.tokenHash).not.toContain(token);
    expect(row).toMatchObject({ tenantId: 't1', name: 'Ash', email: 'ash@example.test', role: 'owner' });
    expect(row.expiresAt.getTime()).toBe(INVITE_DAYS * 24 * 60 * 60 * 1000);
  });

  it('links to the welcome page on the business address', () => {
    expect(inviteLink('https://tacos.example.com', 'a-b_c')).toBe('https://tacos.example.com/welcome?token=a-b_c');
  });
});
