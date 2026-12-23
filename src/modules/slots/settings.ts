import type { SettingsOf } from '~/modules/settings/resolve';
import type { slotSettings } from '~/modules/settings/groups';
import type { SlotRules } from './plan';

export type SlotSettings = SettingsOf<typeof slotSettings>;

/** The owner's settings as the numbers the rules use. */
export function rulesFrom(s: Pick<SlotSettings, 'fill' | 'lengthMinutes' | 'limit' | 'maxSlots'>): SlotRules {
  return { fill: s.fill, lengthMinutes: Number(s.lengthMinutes), limit: s.limit, maxSlots: Number(s.maxSlots) };
}

/** How long before collection an order must be made, in minutes: one slot, or what the owner chose. */
export const noticeMinutes = (s: Pick<SlotSettings, 'notice' | 'lengthMinutes'>) => Number(s.notice === 'slot' ? s.lengthMinutes : s.notice);
