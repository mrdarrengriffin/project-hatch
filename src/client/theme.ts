/** Day or night for the kiosk (settings `kiosk.theme`, `nightFrom`, `dayFrom`). */
export type ThemeSetting = 'day' | 'night' | 'auto';

const minutes = (hhmm: string) => {
  const [h = 0, m = 0] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** The time now in the UK as "HH:MM" (trucks trade on UK time, whatever the tablet's clock zone). */
export function londonTime(now = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
}

/** Night between `nightFrom` and `dayFrom`, across midnight when nightFrom is the later time. */
export function isNight(theme: ThemeSetting, nightFrom: string, dayFrom: string, now: string): boolean {
  if (theme !== 'auto') return theme === 'night';
  const t = minutes(now), night = minutes(nightFrom), day = minutes(dayFrom);
  if (night === day) return false;
  return night > day ? t >= night || t < day : t >= night && t < day;
}
