import type { CardMachineHealth } from './types';

/** Wi-Fi signal in words. Some machines report dBm (e.g. -53); others small numbers (bars). */
export function signalWord(signal: number | null): string | null {
  if (signal === null) return null;
  if (signal < 0) return signal >= -60 ? 'strong' : signal >= -70 ? 'OK' : 'weak';
  return signal >= 3 ? 'strong' : signal === 2 ? 'OK' : 'weak';
}

/** Below this, and not charging, staff are told to plug it in (card machines and kiosk tablets). */
export const LOW_BATTERY = 20;

/** What staff need to do about a card machine, if anything: shown on the KDS bell and beside the card machine. */
export function healthProblem(h: CardMachineHealth | undefined): { kind: 'bad' | 'warn'; text: string } | null {
  if (!h) return null;
  if (h.status === 'offline') return { kind: 'bad', text: 'Disconnected: check it is on and has Wi-Fi' };
  if (h.battery !== null && h.battery <= LOW_BATTERY && h.charging === false) return { kind: 'warn', text: `Battery ${h.battery}%: plug it in` };
  if (h.status === 'attention') return { kind: 'warn', text: 'Needs attention: check its screen' };
  return null;
}
