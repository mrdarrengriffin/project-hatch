import { describe, expect, it } from 'vitest';
import { callerOf } from './client-address';

describe('callerOf', () => {
  it('treats one IPv6 connection as one caller', () => {
    expect(callerOf('2001:db8:0:12:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:0:12::/64');
    expect(callerOf('2001:db8:0:12::1')).toBe(callerOf('2001:0DB8:0000:0012:ffff::9'));
    expect(callerOf('2001:db8:0:13::1')).not.toBe(callerOf('2001:db8:0:12::1'));
    expect(callerOf('2001:db8::1')).toBe('2001:db8:0:0::/64');
  });
  it('keeps IPv4 addresses whole', () => {
    expect(callerOf('203.0.113.9')).toBe('203.0.113.9');
    expect(callerOf('::ffff:203.0.113.9')).toBe('203.0.113.9');
  });
});
