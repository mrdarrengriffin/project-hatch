import { describe, expect, it } from 'vitest';
import { errorText } from './service';

describe('errorText', () => {
  it('keeps the message, not the stack', () => {
    expect(errorText(new Error('Square said no'))).toBe('Square said no');
    expect(errorText('plain')).toBe('plain');
    expect(errorText({ code: 1 })).toBe('{"code":1}');
    expect(errorText(undefined)).toBe('');
  });

  it('keeps it short', () => {
    expect(errorText(new Error('x'.repeat(900)))).toHaveLength(500);
  });
});

describe('problem kinds and levels', async () => {
  const { levelFor, problemKind } = await import('./rules');
  const { AppError } = await import('~/server/errors');

  it('groups repeats that differ only by numbers or ids', () => {
    expect(problemKind('Queuing order 1234 to print failed')).toBe(problemKind('Queuing order 1240 to print failed'));
    expect(problemKind('GET /order/a554cee5-ae10-406b-a01a-07d146770507 failed')).toBe('GET /order/… failed');
    expect(problemKind('A Square webhook with a bad signature was ignored')).toBe('A Square webhook with a bad signature was ignored');
  });

  it('treats a message a person was shown as a notice, the rest as faults', () => {
    expect(levelFor(new AppError('That connection link has expired.'))).toBe('notice');
    expect(levelFor(new Error('D1_ERROR'))).toBe('fault');
    expect(levelFor(undefined, 'notice')).toBe('notice');
  });
});
