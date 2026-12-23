import { describe, expect, it } from 'vitest';
import { areaFor, atLeast, contextText, errorFields, isRoutineFile, redact, requestIdFrom, safePath, shouldKeep } from './rules';

describe('logs', () => {
  it('tells the area from the path', () => {
    expect(areaFor('/kiosk')).toBe('kiosk');
    expect(areaFor('/api/kds/orders')).toBe('kds');
    expect(areaFor('/admin/items/x')).toBe('admin');
    expect(areaFor('/order/abc')).toBe('phone');
    expect(areaFor('/api/cloudprnt/key')).toBe('printing');
    expect(areaFor('/api/payments/square/webhook')).toBe('payments');
    expect(areaFor('/_actions/menu.save')).toBe('other');
  });

  it('keeps warnings and errors, and everything while detailed logging is on', () => {
    expect(shouldKeep('error', false)).toBe(true);
    expect(shouldKeep('warn', false)).toBe(true);
    expect(shouldKeep('info', false)).toBe(false);
    expect(shouldKeep('debug', true)).toBe(true);
    expect(atLeast('warn', 'info')).toBe(true);
    expect(atLeast('debug', 'info')).toBe(false);
  });

  it('hides secrets, card numbers and personal details', () => {
    expect(
      redact({ orderId: 'o1', password: 'x', accessToken: 'y', customerName: 'Sam', phone: '07', nested: { email: 'a@b.c', note: 'card 4111 1111 1111 1111' } }),
    ).toEqual({ orderId: 'o1', password: '[hidden]', accessToken: '[hidden]', customerName: '[hidden]', phone: '[hidden]', nested: { email: '[hidden]', note: 'card [card number]' } });
    expect(redact({ key: 'k', printerKey: 'k', pin_hash: 'h', pairingCode: 'c', name: 'Sam', errorCode: 'E1', statusCode: 500, monkey: 'ok', shipping: 'ok' })).toEqual({
      key: '[hidden]',
      printerKey: '[hidden]',
      pin_hash: '[hidden]',
      pairingCode: '[hidden]',
      name: '[hidden]',
      errorCode: 'E1',
      statusCode: 500,
      monkey: 'ok',
      shipping: 'ok',
    });
    expect(redact({ totalPence: 1250, items: ['a'] })).toEqual({ totalPence: 1250, items: ['a'] });
  });

  it('stores context with the error, cut to size', () => {
    expect(contextText(undefined)).toBeNull();
    const text = contextText({ orderId: 'o1' }, new Error('Square said no'))!;
    expect(JSON.parse(text)).toMatchObject({ orderId: 'o1', error: { name: 'Error', message: 'Square said no' } });
    expect(contextText({ big: 'x'.repeat(10_000) })!.length).toBeLessThanOrEqual(1001 + 20);
  });

  it('uses the ray id for the request id when there is one', () => {
    expect(requestIdFrom(new Headers({ 'cf-ray': '8f1a2b3c4d5e6f70-LHR' }))).toBe('8f1a2b3c4d5e6f70');
    expect(requestIdFrom(new Headers(), () => '12345678-1234-1234-1234-123456789012')).toBe('1234567812341234');
  });

  it('hides printer keys in paths and skips routine files', () => {
    expect(safePath('/api/cloudprnt/uLIYW7Zt4pkU')).toBe('/api/cloudprnt/[key]');
    expect(safePath('/admin/items/i_classic')).toBe('/admin/items/i_classic');
    expect(safePath('/api/printers/star/uLIYW7Zt4pkU')).toBe('/api/printers/star/[key]');
    expect(safePath('/api/print/uLIYW7Zt4pkU')).toBe('/api/print/[key]');
    expect(isRoutineFile('/_astro/fonts/inter.woff2')).toBe(true);
    expect(isRoutineFile('/media/abc.jpg')).toBe(true);
    expect(isRoutineFile('/admin/items')).toBe(false);
  });
});

describe('a failed query (D75)', () => {
  const err = Object.assign(new Error('Failed query: insert into print_jobs values (?, ?)\nparams: t_demo,Sam Customer'), { cause: new Error('D1_ERROR: no such table: print_jobs') });
  it('keeps the SQL and the reason, never the values', () => {
    const kept = JSON.stringify([errorFields(err), contextText({}, err)]);
    expect(kept).not.toContain('Sam Customer');
    expect(kept).toContain('insert into print_jobs');
    expect(kept).toContain('no such table');
  });
});
