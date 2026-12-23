const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export const slotClock = (ms: number) => clock.format(ms);

/** A collection time as the owner shows them: "18:15 – 18:30", or "18:15". Safe in the browser. */
export const slotLabel = (start: number, showAs: 'window' | 'time', lengthMinutes: number) =>
  showAs === 'time' ? slotClock(start) : `${slotClock(start)} – ${slotClock(start + lengthMinutes * 60_000)}`;
