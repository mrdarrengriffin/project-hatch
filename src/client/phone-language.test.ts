import { describe, expect, it } from 'vitest';
import { phoneLanguage } from './phone-language';

describe('phoneLanguage', () => {
  const offered = ['en', 'pl', 'es'] as const;
  it("starts in the phone's own language when it's offered", () => {
    expect(phoneLanguage(offered, null, ['pl-PL', 'en-GB'])).toBe('pl');
    expect(phoneLanguage(offered, null, ['de-DE', 'es-419'])).toBe('es');
  });
  it('stays in English for someone who reads English first, or no language offered', () => {
    expect(phoneLanguage(offered, null, ['en-US', 'pl'])).toBe('en');
    expect(phoneLanguage(offered, null, ['fr-FR'])).toBe('en');
  });
  it('keeps what they chose, unless it is no longer offered', () => {
    expect(phoneLanguage(offered, 'en', ['pl'])).toBe('en');
    expect(phoneLanguage(offered, 'es', ['pl'])).toBe('es');
    expect(phoneLanguage(['en', 'pl'], 'es', ['pl'])).toBe('en');
  });
});
