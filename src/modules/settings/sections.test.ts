import { describe, expect, it } from 'vitest';
import { fieldsOf } from './form';
import { kdsSettings, kioskSettings, paymentSettings } from './groups';
import { canOpen, canSave, formParts, SECTIONS, sectionsFor } from './sections';

describe('settings sections (docs/structure.md)', () => {
  it('owners see every section; managers the day-to-day ones; staff none', () => {
    expect(sectionsFor('owner').map((s) => s.id)).toEqual(SECTIONS.map((s) => s.id));
    expect(sectionsFor('manager').map((s) => s.id)).toEqual(['kiosk', 'kitchen-display', 'printing', 'statuses', 'reasons']);
    expect(sectionsFor('staff')).toEqual([]);
    expect(canOpen('manager', SECTIONS.find((s) => s.id === 'payments')!)).toBe(false);
  });

  it('managers may only save fields shown in their sections, or the Stock and Menus settings', () => {
    expect(canSave('manager', 'kiosk', ['splashHeading', 'askCustomerName'])).toBe(true);
    expect(canSave('manager', 'kds', ['autoPrint'])).toBe(true);
    expect(canSave('manager', 'payments', ['cashAccepted'])).toBe(false);
    expect(canSave('manager', 'stock', ['clearSoldOutAtClose'])).toBe(true);
    expect(canSave('staff', 'kiosk', ['splashHeading'])).toBe(false);
    expect(canSave('owner', 'payments', ['squareMode'])).toBe(true);
  });

  it('puts every setting somewhere on screen, exactly once', () => {
    const shown = [...SECTIONS.flatMap((s) => s.parts), formParts('stock')!.parts[0]!, formParts('menu')!.parts[0]!].flatMap((p) => p.keys.map((k) => `${p.group.id}.${k}`));
    expect(new Set(shown).size).toBe(shown.length);
    // Every field of these groups has a home (splashLogoKey is set by the logo upload, not typed).
    for (const g of [kioskSettings, kdsSettings, paymentSettings]) {
      for (const f of fieldsOf(g)) if (f.key !== 'splashLogoKey') expect(shown).toContain(`${g.id}.${f.key}`);
    }
  });

  it('labels settings in plain words with help', () => {
    const [cash] = fieldsOf(paymentSettings, ['cashAccepted']);
    expect(cash).toMatchObject({ label: 'Take cash', input: { kind: 'boolean' } });
    expect(cash!.help).toContain('Pay cash at the window');
  });
});
