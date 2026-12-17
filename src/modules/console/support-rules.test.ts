import { describe, expect, it } from 'vitest';
import { consoleOrigin, supportIsOpen, VISIT_HOURS } from './support-rules';

const H = 60 * 60 * 1000;

describe('support access', () => {
  it('lasts a few hours from the hand-over', () => {
    expect(supportIsOpen(undefined, H)).toBe(false);
    expect(supportIsOpen(0, H)).toBe(true);
    expect(supportIsOpen(0, VISIT_HOURS * H)).toBe(false);
    expect(supportIsOpen(2 * H, H)).toBe(false);
  });

  it('finds the Console from a business address', () => {
    expect(consoleOrigin(new URL('https://tacos.example.com/admin'), 'console')).toBe('https://console.example.com');
    expect(consoleOrigin(new URL('http://demo.localhost:4380/admin'), 'console')).toBe('http://console.localhost:4380');
    expect(consoleOrigin(new URL('http://localhost:4380/admin'), 'console')).toBe('http://console.localhost:4380');
  });
});
