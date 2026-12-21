import { describe, expect, it } from 'vitest';
import { logFilter, logRow, readLogQuery } from './view';

describe('the Logs page', () => {
  it('reads its filters, ignoring ones it does not know', () => {
    const q = readLogQuery(new URLSearchParams('business=t1&level=warn&area=kiosk&request=%20r1%20&q=printer'));
    expect(q).toEqual({ business: 't1', level: 'warn', area: 'kiosk', request: 'r1', q: 'printer' });
    expect(readLogQuery(new URLSearchParams('level=loud&area=moon'))).toMatchObject({ level: 'debug', area: '' });
  });

  it('turns them into a filter: none means lines with no business', () => {
    expect(logFilter(readLogQuery(new URLSearchParams('business=none')))).toMatchObject({ tenantId: null });
    expect(logFilter(readLogQuery(new URLSearchParams('')), 5)).toMatchObject({ tenantId: undefined, minLevel: 'debug', afterId: 5 });
  });

  it('shows a line with its business name and readable context', () => {
    const row = logRow(
      { id: 1, tenantId: 't1', level: 'error', area: 'payments', message: 'Refund failed', context: '{"orderId":"o1"}', requestId: 'r1', source: 'POST /x', actor: null, at: new Date(Date.UTC(2026, 11, 21, 12, 0, 5)) },
      new Map([['t1', 'Demo Street Food']]),
    );
    expect(row).toMatchObject({ business: 'Demo Street Food', area: 'Payments', at: '21 Dec, 12:00:05', actor: '', context: '{\n  "orderId": "o1"\n}' });
  });
});
