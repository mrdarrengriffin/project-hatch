import { describe, expect, it } from 'vitest';
import { fieldsOf } from './form';
import { kdsSettings, kioskSettings, paymentSettings, phoneSettings, slotSettings } from './groups';
import { canOpen, formParts, SECTIONS, sectionsFor, sectionsWith } from './sections';
import { DEFAULT_PERMISSIONS, permissionsFor } from '../staff/permissions';

describe('settings sections (docs/structure.md)', () => {
  const person = (role: 'owner' | 'manager' | 'staff') => ({ role, can: permissionsFor(role, DEFAULT_PERMISSIONS) });

  it('owners see every section; managers the day-to-day ones; staff none (by default)', () => {
    expect(sectionsFor(person('owner')).map((s) => s.id)).toEqual(SECTIONS.map((s) => s.id));
    expect(sectionsFor(person('manager')).map((s) => s.id)).toEqual(['kiosk', 'kitchen-display', 'pausing', 'phone', 'time-slots', 'printing', 'statuses', 'reasons']);
    expect(sectionsFor(person('staff'))).toEqual([]);
    expect(canOpen(person('manager'), SECTIONS.find((s) => s.id === 'payments')!)).toBe(false);
  });

  it('leaves out the sections of optional features a business hasn’t got (D58)', () => {
    expect(sectionsWith(SECTIONS, new Set()).map((s) => s.id)).not.toContain('phone');
    expect(sectionsWith(SECTIONS, new Set(['phone'])).map((s) => s.id)).toContain('phone');
    // Time slots are an extra on top of phone ordering: they need both.
    expect(sectionsWith(SECTIONS, new Set(['phone'])).map((s) => s.id)).not.toContain('time-slots');
    expect(sectionsWith(SECTIONS, new Set(['slots'])).map((s) => s.id)).not.toContain('time-slots');
    expect(sectionsWith(SECTIONS, new Set(['phone', 'slots'])).map((s) => s.id)).toContain('time-slots');
  });

  it('saving the Stock and Menus pages’ settings needs stock and menu; sections need settings or the owner', () => {
    expect(formParts('stock')!.need).toBe('stock');
    expect(formParts('menu')!.need).toBe('menu');
    expect(formParts('kiosk')!.need).toBe('settings');
    expect(formParts('payments')!.need).toBe('owner');
  });

  it('puts every setting somewhere on screen, exactly once', () => {
    const shown = [...SECTIONS.flatMap((s) => s.parts), formParts('stock')!.parts[0]!, formParts('menu')!.parts[0]!].flatMap((p) => p.keys.map((k) => `${p.group.id}.${k}`));
    expect(new Set(shown).size).toBe(shown.length);
    // Every field of these groups has a home (cardProvider is set by "Use for card
    // payments" under Card providers; it isn't typed).
    const elsewhere = new Set(['cardProvider', 'laterStopped']);
    for (const g of [kioskSettings, kdsSettings, paymentSettings, phoneSettings, slotSettings]) {
      for (const f of fieldsOf(g)) if (!elsewhere.has(f.key)) expect(shown).toContain(`${g.id}.${f.key}`);
    }
  });

  it('labels settings in plain words with help', () => {
    const [cash] = fieldsOf(paymentSettings, ['cashAccepted']);
    expect(cash).toMatchObject({ label: 'Take cash', input: { kind: 'boolean' } });
    expect(cash!.help).toContain('Pay at the window');
  });
});
