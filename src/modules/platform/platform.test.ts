import { describe, expect, it } from 'vitest';
import { fromLondonInput, toLondonInput } from '~/server/time';
import { formRows, noticeFromForm, noticeInput, reasonDefaults, reasonsFromForm, statusDefaults, statusesFromForm, taxRatesFromForm, taxRateDefaults } from './inputs';
import { changedParts, cleanStarting, HATCH_DEFAULTS, resolveNewBusiness, startingFromForm } from './new-business';
import { noticeState, parseNotice, showingNotice } from './notice';

const form = (entries: [string, string][]) => {
  const f = new FormData();
  for (const [k, v] of entries) f.append(k, v);
  return f;
};

describe('London times in forms', () => {
  it('reads winter and summer times', () => {
    expect(new Date(fromLondonInput('2026-12-20T22:00')!).toISOString()).toBe('2026-12-20T22:00:00.000Z');
    expect(new Date(fromLondonInput('2026-07-01T09:30')!).toISOString()).toBe('2026-07-01T08:30:00.000Z');
  });

  it('round-trips, including across the clocks changing', () => {
    for (const t of ['2026-03-29T00:30', '2026-03-29T03:00', '2026-10-25T00:30', '2026-10-25T02:00', '2026-12-31T23:59']) {
      expect(toLondonInput(fromLondonInput(t)!)).toBe(t);
    }
  });

  it('refuses what isn’t a date and time', () => {
    expect(fromLondonInput('tomorrow')).toBeNull();
    expect(fromLondonInput('')).toBeNull();
  });
});

describe('the notice', () => {
  const at = (iso: string) => Date.parse(iso);
  const notice = { on: true, message: 'Maintenance at 2am', from: at('2026-12-20T00:00Z'), until: at('2026-12-20T03:00Z') };

  it('shows only while on and between its times', () => {
    expect(noticeState(notice, at('2026-12-19T23:00Z'))).toBe('waiting');
    expect(showingNotice(notice, at('2026-12-20T01:00Z'))).toBe('Maintenance at 2am');
    expect(noticeState(notice, at('2026-12-20T03:00Z'))).toBe('ended');
    expect(noticeState({ ...notice, on: false }, at('2026-12-20T01:00Z'))).toBe('off');
    expect(showingNotice({ ...notice, from: null, until: null }, 0)).toBe('Maintenance at 2am');
  });

  it('treats anything odd in storage as no notice', () => {
    expect(parseNotice(undefined)).toEqual({ on: false, message: '', from: null, until: null });
    expect(parseNotice({ on: 'yes', message: 3, from: 'x' })).toEqual({ on: false, message: '', from: null, until: null });
  });

  it('needs a message when on, and an end after the start', () => {
    const read = (entries: [string, string][]) => noticeInput.safeParse(noticeFromForm(form(entries)));
    expect(read([['on', 'on'], ['message', ' ']]).success).toBe(false);
    expect(read([['message', 'Later'], ['from', '2026-12-20T02:00'], ['until', '2026-12-20T01:00']]).success).toBe(false);
    expect(read([['message', 'Later'], ['from', 'nonsense']]).success).toBe(false);
    const ok = read([['on', 'on'], ['message', 'Back soon'], ['until', '2026-12-20T01:00']]);
    expect(ok.success && ok.data).toEqual({ on: true, message: 'Back soon', from: null, until: Date.parse('2026-12-20T01:00Z') });
  });
});

describe('list forms', () => {
  it('reads rows in number order, whatever order they were posted in', () => {
    const rows = formRows(form([['vat-1-name', 'B'], ['vat-0-name', 'A'], ['vat-10-name', 'C'], ['other-0-name', 'x']]), 'vat');
    expect(rows.map((r) => r.name)).toEqual(['A', 'B', 'C']);
  });

  it('reads statuses with their ticks', () => {
    const f = form([['status-0-name', 'New'], ['status-0-colour', '#f59e0b'], ['status-0-alerting', 'on'], ['status-1-name', 'Done'], ['status-1-colour', '#000000'], ['status-1-closed', 'on']]);
    const parsed = statusDefaults.parse(statusesFromForm(f));
    expect(parsed).toEqual([
      { name: 'New', colour: '#f59e0b', alerting: true, closed: false, customerVisible: false, ready: false },
      { name: 'Done', colour: '#000000', alerting: false, closed: true, customerVisible: false, ready: false },
    ]);
  });

  it('needs an open and a closed status', () => {
    const f = form([['status-0-name', 'New'], ['status-0-colour', '#f59e0b']]);
    expect(statusDefaults.safeParse(statusesFromForm(f)).success).toBe(false);
  });

  it('needs a cancel, refund and free reason', () => {
    const f = form([['reason-void-0-label', 'Oops'], ['reason-refund-0-label', 'Cold'], ['reason-waste-0-label', 'Dropped']]);
    const parsed = reasonDefaults.safeParse(reasonsFromForm(f));
    expect(!parsed.success && parsed.error.issues[0]!.message).toMatch(/free reason/);
    f.append('reason-comp-0-label', 'On the house');
    expect(reasonDefaults.parse(reasonsFromForm(f)).map((r) => r.kind)).toEqual(['void', 'refund', 'comp', 'waste']);
  });

  it('reads VAT rates as basis points', () => {
    expect(taxRateDefaults.parse(taxRatesFromForm(form([['vat-0-name', 'Reduced'], ['vat-0-rate', '5.5%']])))).toEqual([{ name: 'Reduced', rateBp: 550 }]);
    expect(taxRateDefaults.safeParse(taxRatesFromForm(form([['vat-0-name', 'Odd'], ['vat-0-rate', '120']]))).success).toBe(false);
  });
});

describe('what new businesses start with', () => {
  it('is Hatch’s own until changed', () => {
    const d = resolveNewBusiness(undefined);
    expect(d).toEqual(HATCH_DEFAULTS);
    expect(Object.values(changedParts(d))).toEqual([false, false, false, false, false]);
  });

  it('falls back part by part when what’s stored no longer fits', () => {
    const d = resolveNewBusiness({ statuses: [{ name: 'Only open', colour: '#000000', alerting: false, closed: false, customerVisible: true }], taxRates: [{ name: 'Zero', rateBp: 0 }] });
    expect(d.statuses).toEqual(HATCH_DEFAULTS.statuses);
    expect(d.taxRates).toEqual([{ name: 'Zero', rateBp: 0 }]);
    expect(changedParts(d)).toMatchObject({ statuses: false, taxRates: true });
  });

  it('keeps only valid starting settings that differ from Hatch’s', () => {
    expect(cleanStarting({ kds: { lateAfterMinutes: 15, sounds: true }, kiosk: { inactivityMinutes: 999 }, payments: { cashAccepted: true } })).toEqual({ kds: { lateAfterMinutes: 15 } });
  });

  it('reads the settings form, storing only changes', () => {
    const f = form([['kds.lateAfterMinutes', '15'], ['kds.sounds', 'on'], ['business.dayStartsAt', '04:00']]);
    const read = startingFromForm(f);
    expect('settings' in read && read.settings.kds).toEqual({ lateAfterMinutes: 15, autoPrint: false });
    expect('settings' in read && read.settings.business).toBeUndefined();
  });

  it('says which setting is wrong', () => {
    const read = startingFromForm(form([['kds.lateAfterMinutes', '500']]));
    expect('problem' in read && read.problem).toMatch(/^An order is late after \(minutes\):/);
  });
});
