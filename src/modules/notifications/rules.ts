import type { DeviceState } from '~/modules/devices/health';

/** `bad` stops the device working; `warn` needs someone soon. */
export type AlertLevel = 'bad' | 'warn';
/**
 * Why it's over: `fixed`; `changed` into another problem (paper low, then out); `off` (staff took it offline or paused
 * it); `removed`; or `closed`, still wrong when ordering closed.
 */
export type EndReason = 'fixed' | 'changed' | 'off' | 'removed' | 'closed';

/** The same thing again this soon after it was fixed is the same trouble, not news. */
export const REPEAT_WITHIN_MS = 10 * 60_000;
/** Time to switch everything on after ordering opens, before a silent device is a problem. */
export const SETTLE_MS = 3 * 60_000;
export const KEEP_NOTIFICATIONS_DAYS = 30;

export interface Trouble {
  kind: string;
  level: AlertLevel;
  what: string;
  advice: string;
}

const upper = (s: string) => s.slice(0, 1).toUpperCase() + s.slice(1);

/** A device's status as something to tell people, or null when nothing is wrong. "Battery 14%: plug it in" splits at the colon. */
export function troubleFrom(state: DeviceState): Trouble | null {
  if (state.level !== 'bad' && state.level !== 'warn') return null;
  // The row has its own times.
  const text = state.text.replace(/ (since|at) \d\d:\d\d$/, '');
  const [what, ...rest] = text.split(': ');
  const advice = rest.join(': ');
  return { kind: what!.toLowerCase().replace(/\d+/g, '#'), level: state.level, what: what!, advice: advice ? `${upper(advice)}.` : (ADVICE[what!.toLowerCase()] ?? '') };
}

const ADVICE: Record<string, string> = {
  'out of paper': 'Put a new roll in.',
  'paper low': 'Have a new roll ready.',
  'cover open': 'Close the cover.',
  'not responding': 'Check it’s on and has Wi-Fi.',
  'kiosk closed': 'Open the kiosk on the tablet again.',
};

/** "Kitchen printer: out of paper". */
export const alertTitle = (a: { deviceName: string; what: string }) => `${a.deviceName}: ${a.what.slice(0, 1).toLowerCase()}${a.what.slice(1)}`;
