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
