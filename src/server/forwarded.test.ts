import { describe, expect, it } from 'vitest';
import { withoutClaimedAddress } from './forwarded';

describe('withoutClaimedAddress', () => {
  it('drops every claim about the address and keeps the rest', async () => {
    const req = withoutClaimedAddress(
      new Request('https://tacos.example.com/login', {
        method: 'POST',
        body: 'email=a',
        headers: { 'X-Forwarded-Host': 'console.example.com', 'X-Forwarded-Proto': 'https', Forwarded: 'host=console.example.com', Cookie: 'a=1' },
      }),
    );
    expect([...req.headers.keys()].filter((h) => h.includes('forwarded'))).toEqual([]);
    expect(req.headers.get('cookie')).toBe('a=1');
    expect(req.url).toBe('https://tacos.example.com/login');
    expect(req.method).toBe('POST');
    expect(await req.text()).toBe('email=a');
  });

  it('leaves an ordinary request as it is', () => {
    const req = new Request('https://tacos.example.com/');
    expect(withoutClaimedAddress(req)).toBe(req);
  });
});
