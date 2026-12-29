import { describe, expect, it } from 'vitest';
import { cleanOverrides } from './resolve';
import { fieldsOf, humanize, readSettingsForm } from './form';
import { kioskSettings, orderingSettings, phoneSettings } from './groups';

const form = (entries: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
};

describe('settings forms', () => {
  it('reads each field kind from the schema', () => {
    const kinds = Object.fromEntries(fieldsOf(orderingSettings).map((f) => [f.key, f.input]));
    expect(kinds.showBusy).toEqual({ kind: 'enum', options: ['always', 'steady', 'busyOnly', 'never'] });
    expect(kinds.pauseMinutes).toEqual({ kind: 'number' });
    expect(kinds.menuId).toEqual({ kind: 'string', nullable: true });
    expect(humanize('returnAfterOrderSeconds')).toBe('Return after order seconds');
  });

  it('at the account scope, posts every field (unchecked = off)', () => {
    const values = readSettingsForm(kioskSettings, form({ askCustomerName: 'on', inactivityMinutes: '3', splashHeading: '' }), true);
    expect(values).toMatchObject({ askCustomerName: true, splash: false, inactivityMinutes: 3, splashHeading: '' });
    expect(() => cleanOverrides(kioskSettings, values)).not.toThrow();
  });

  it('keeps the default for a blank time, rather than failing', () => {
    const values = readSettingsForm(kioskSettings, form({ nightFrom: '', dayFrom: '07:30' }), true);
    expect(values).not.toHaveProperty('nightFrom');
    expect(values.dayFrom).toBe('07:30');
  });

  it('at a narrower scope, only overrides what was set', () => {
    const values = readSettingsForm(kioskSettings, form({ askCustomerName: 'yes', splash: 'inherit', inactivityMinutes: '' }), false);
    expect(values).toEqual({ askCustomerName: true });
  });
});

describe('money settings (#47)', () => {
  it('shows a field ending in Pence as money, and reads pounds typed into it as pence', () => {
    expect(fieldsOf(phoneSettings, ['maxOrderPence'])[0]!.input).toEqual({ kind: 'money' });
    expect(readSettingsForm(phoneSettings, form({ 'maxOrderPence': '149.99' }), true, ['maxOrderPence'])).toEqual({ maxOrderPence: 14_999 });
    expect(readSettingsForm(phoneSettings, form({ 'maxOrderPence': '£1,200' }), true, ['maxOrderPence'])).toEqual({ maxOrderPence: 120_000 });
  });
});
