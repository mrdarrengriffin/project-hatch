import { describe, expect, it } from 'vitest';
import { byWorst, cronCheck, overallLevel, problemsCheck, squareCheck } from './health-rules';

const MIN = 60_000;

describe('health board checks', () => {
  it('flags a scheduled job that has stopped', () => {
    expect(cronCheck(null).level).toBe('warn');
    expect(cronCheck(new Date(0), 3 * MIN)).toEqual({ level: 'ok', text: 'Ran 3 min ago' });
    expect(cronCheck(new Date(0), 20 * MIN)).toEqual({ level: 'bad', text: 'Last ran 20 min ago' });
  });

  it('judges Square by what the business is doing', () => {
    expect(squareCheck('simulated', null, 'active').level).toBe('off');
    expect(squareCheck('square', null, 'trial').level).toBe('off');
    expect(squareCheck('square', null, 'active').level).toBe('warn');
    expect(squareCheck('square', { status: 'revoked', environment: 'production' }, 'active').level).toBe('bad');
    expect(squareCheck('square', { status: 'connected', environment: 'sandbox' }, 'active').level).toBe('warn');
    expect(squareCheck('square', { status: 'connected', environment: 'sandbox' }, 'trial').level).toBe('ok');
    expect(squareCheck('square', { status: 'connected', environment: 'production' }, 'active')).toEqual({ level: 'ok', text: 'Connected' });
  });

  it('counts recent problems', () => {
    expect(problemsCheck(0).level).toBe('ok');
    expect(problemsCheck(3)).toEqual({ level: 'warn', text: '3 in 24 hours' });
  });

  it('puts the worst businesses first', () => {
    const rows = [
      { name: 'B', level: 'ok' as const },
      { name: 'A', level: 'off' as const },
      { name: 'D', level: 'bad' as const },
      { name: 'C', level: 'warn' as const },
      { name: 'A2', level: 'ok' as const },
    ];
    expect(byWorst(rows).map((r) => r.name)).toEqual(['D', 'C', 'A2', 'B', 'A']);
    expect(overallLevel(['ok', 'warn', 'off'])).toBe('warn');
    expect(overallLevel(['off'])).toBe('off');
  });
});
