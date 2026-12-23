/**
 * Who is calling, for limits: the address Cloudflare saw. One IPv6 connection owns billions of addresses (a /64), so
 * those count as one caller (D75).
 */
export function clientAddress(request: Request): string {
  return callerOf(request.headers.get('cf-connecting-ip') ?? 'unknown');
}

export function callerOf(address: string): string {
  const a = address.trim().toLowerCase();
  if (!a.includes(':')) return a;
  // An IPv4 address written as IPv6 (::ffff:203.0.113.9).
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a);
  if (v4) return v4[1]!;
  const [head = '', tail] = a.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}
