import { describe, expect, it } from 'vitest';
import { consoleOrigin, describeChange, visitIsOpen, visitState, VISIT_HOURS } from './visits';

const H = 60 * 60 * 1000;

describe('support visits', () => {
  it('are open from the hand-over until Leave, for at most a few hours', () => {
    const startedAt = new Date(0);
    expect(visitIsOpen({ startedAt: null, endedAt: null }, 1)).toBe(false);
    expect(visitIsOpen({ startedAt, endedAt: null }, H)).toBe(true);
    expect(visitIsOpen({ startedAt, endedAt: new Date(H) }, H)).toBe(false);
    expect(visitIsOpen({ startedAt, endedAt: null }, VISIT_HOURS * H)).toBe(false);
  });

  it('say whether they are waiting, open or over', () => {
    expect(visitState({ startedAt: null, endedAt: null })).toBe('waiting');
    expect(visitState({ startedAt: new Date(0), endedAt: null }, H)).toBe('open');
    expect(visitState({ startedAt: new Date(0), endedAt: new Date(1) }, H)).toBe('ended');
  });

  it('log changes by action name or page, and ignore reads', () => {
    const u = (s: string) => new URL(s, 'http://demo.localhost');
    expect(describeChange('GET', u('/admin/items'))).toBeNull();
    expect(describeChange('POST', u('/_actions/menu.saveItem'))).toBe('menu.saveItem');
    expect(describeChange('POST', u('/admin/items/1?_action=menu.saveItem'))).toBe('menu.saveItem');
    expect(describeChange('POST', u('/admin/settings/kiosk'))).toBe('/admin/settings/kiosk');
  });

  it('find the Console from a business address', () => {
    expect(consoleOrigin(new URL('https://tacos.example.com/admin'), 'console')).toBe('https://console.example.com');
    expect(consoleOrigin(new URL('http://demo.localhost:4380/admin'), 'console')).toBe('http://console.localhost:4380');
    expect(consoleOrigin(new URL('http://localhost:4380/admin'), 'console')).toBe('http://console.localhost:4380');
  });
});
