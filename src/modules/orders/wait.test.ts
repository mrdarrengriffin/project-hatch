import { describe, expect, it } from 'vitest';
import { busyBadge, estimateMinutes, fitWait, levelFor, madeStatusIds, samplesFrom, waitPhrase, type BadgeSettings } from './wait';

const min = 60_000;

describe('waiting time', () => {
  it('adds a little for every order waiting', () => {
    expect(estimateMinutes({ baseMinutes: 4, perOrderMinutes: 1 }, 0)).toBe(4);
    expect(estimateMinutes({ baseMinutes: 4, perOrderMinutes: 1.5 }, 6)).toBe(13);
  });

  it('shows a 5-minute band', () => {
    expect(waitPhrase(3)).toBe('in under 5 minutes');
    expect(waitPhrase(5)).toBe('in about 5–10 minutes');
    expect(waitPhrase(13)).toBe('in about 10–15 minutes');
    expect(waitPhrase(75)).toBe('in over an hour');
  });

  it('counts the orders waiting when each was placed', () => {
    const s = samplesFrom([
      { placedAt: 0, readyAt: 5 * min },
      { placedAt: 1 * min, readyAt: 7 * min },
      { placedAt: 2 * min, readyAt: 9 * min },
      { placedAt: 10 * min, readyAt: 14 * min },
      { placedAt: 20 * min, readyAt: 200 * min }, // forgotten on the screen
    ]);
    expect(s).toEqual([
      { waiting: 0, minutes: 5 },
      { waiting: 1, minutes: 6 },
      { waiting: 2, minutes: 7 },
      { waiting: 0, minutes: 4 },
    ]);
  });

  it('learns the two numbers from past orders', () => {
    const samples = Array.from({ length: 120 }, (_, i) => ({ waiting: i % 10, minutes: 3 + 1.2 * (i % 10) + ((i % 3) - 1) * 0.5 }));
    expect(fitWait(samples)).toEqual({ baseMinutes: 3, perOrderMinutes: 1 });
    expect(fitWait(samples.slice(0, 10))).toBeNull();
  });

  it('never learns that a longer queue means a shorter wait', () => {
    const samples = Array.from({ length: 60 }, (_, i) => ({ waiting: i % 5, minutes: 10 - (i % 5) }));
    expect(fitWait(samples)).toEqual({ baseMinutes: 8, perOrderMinutes: 0 });
  });

  it('treats the ready status and anything after it as made', () => {
    const ids = madeStatusIds([
      { id: 'new', sort: 1, closed: false },
      { id: 'cooking', sort: 2, closed: false },
      { id: 'ready', sort: 3, closed: false },
      { id: 'collected', sort: 4, closed: true },
    ]);
    expect([...ids].sort()).toEqual(['collected', 'ready']);
  });

});

describe('busy badge', () => {
  const s: BadgeSettings = {
    showBusy: 'always',
    showWait: true,
    quietBelowMinutes: 10,
    busyFromMinutes: 20,
    quietHeadline: 'We’re quiet!',
    normalHeadline: 'Steady at the moment.',
    busyHeadline: 'We’re busy!',
    busyMessage: '',
  };

  it('picks the level from the estimate', () => {
    expect([9.5, 10, 19.5, 20].map((m) => levelFor(m, s))).toEqual(['quiet', 'normal', 'normal', 'busy']);
  });

  it('says how busy and how long', () => {
    expect(busyBadge(7, false, s)).toEqual({
      level: 'quiet',
      headline: 'We’re quiet!',
      sentence: 'You should have your order in about 5–10 minutes.',
      readyIn: 'Ready in about 5–10 minutes',
    });
    expect(busyBadge(22, false, { ...s, showWait: false })).toEqual({ level: 'busy', headline: 'We’re busy!', sentence: null, readyIn: null });
  });

  it('shows only the levels chosen', () => {
    expect(busyBadge(7, false, { ...s, showBusy: 'steady' })).toBeNull();
    expect(busyBadge(12, false, { ...s, showBusy: 'steady' })?.level).toBe('normal');
    expect(busyBadge(12, false, { ...s, showBusy: 'busyOnly' })).toBeNull();
    expect(busyBadge(25, false, { ...s, showBusy: 'never' })).toBeNull();
  });

  it('lets the Busy switch override everything, without a time', () => {
    expect(busyBadge(3, true, { ...s, showBusy: 'never' })).toEqual({ level: 'busy', headline: 'We’re busier than usual.', sentence: 'Thanks for your patience.', readyIn: null });
    expect(busyBadge(3, true, { ...s, busyMessage: 'Big queue, sorry!' })?.headline).toBe('Big queue, sorry!');
  });
});
