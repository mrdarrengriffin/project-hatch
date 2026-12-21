import { beforeEach, describe, expect, it, vi } from 'vitest';

const saved: unknown[][] = [];
vi.mock('~/modules/logs/service', () => ({ saveLogLines: async (_db: unknown, lines: unknown[]) => void saved.push(lines) }));
vi.mock('./db', () => ({ getDb: () => ({}) }));
const { currentRequestId, log, updateLogScope, withLogScope } = await import('./log');

const scope = { requestId: 'r1', tenantId: null, area: 'kiosk' as const, source: 'GET /kiosk', actor: null, detailed: false };

describe('the logger', () => {
  beforeEach(() => {
    saved.length = 0;
    vi.spyOn(console, 'debug').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('keeps warnings and errors from a request in one write, with what the request knew', async () => {
    await withLogScope(scope, async () => {
      expect(currentRequestId()).toBe('r1');
      updateLogScope({ tenantId: 't1', actor: 'user:u1 (owner)' });
      log.info('Menu loaded');
      log.warn('Printer slow', { ms: 4200 });
      log.error('Refund failed', new Error('Square said no'), { orderId: 'o1', phone: '07123' });
    });
    expect(saved).toHaveLength(1);
    const lines = saved[0] as { level: string; tenantId: string; actor: string; requestId: string; context: string }[];
    expect(lines.map((l) => l.level)).toEqual(['warn', 'error']);
    expect(lines[1]).toMatchObject({ tenantId: 't1', actor: 'user:u1 (owner)', requestId: 'r1' });
    expect(JSON.parse(lines[1]!.context)).toMatchObject({ orderId: 'o1', phone: '[hidden]', error: { message: 'Square said no' } });
  });

  it('keeps everything while detailed logging is on, up to the cap', async () => {
    await withLogScope({ ...scope, detailed: true }, async () => {
      for (let i = 0; i < 250; i++) log.debug('step', { i });
    });
    expect((saved[0] as unknown[]).length).toBe(200);
  });

  it('writes nothing when there is nothing to keep, and works outside a request', async () => {
    await withLogScope(scope, async () => log.info('fine'));
    log.error('no scope');
    expect(saved).toHaveLength(0);
    expect(currentRequestId()).toBeNull();
  });
});
