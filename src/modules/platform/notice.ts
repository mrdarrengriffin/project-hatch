/**
 * The notice (issue #12): one message from the platform to every business, e.g. planned maintenance. Set in the
 * Console; shown across each business's admin and kitchen display, never on the kiosk (customers don't need it).
 */
export interface Notice {
  on: boolean;
  message: string;
  /** UTC milliseconds; null: from now, until switched off. */
  from: number | null;
  until: number | null;
}

export const NO_NOTICE: Notice = { on: false, message: '', from: null, until: null };

/** A stored notice, or none if what's stored doesn't fit. */
export function parseNotice(value: unknown): Notice {
  if (!value || typeof value !== 'object') return NO_NOTICE;
  const v = value as Record<string, unknown>;
  const time = (t: unknown) => (typeof t === 'number' && Number.isFinite(t) ? t : null);
  return {
    on: v.on === true,
    message: typeof v.message === 'string' ? v.message : '',
    from: time(v.from),
    until: time(v.until),
  };
}

export type NoticeState = 'off' | 'waiting' | 'showing' | 'ended';

export function noticeState(notice: Notice, now: number): NoticeState {
  if (!notice.on || !notice.message) return 'off';
  if (notice.until !== null && now >= notice.until) return 'ended';
  if (notice.from !== null && now < notice.from) return 'waiting';
  return 'showing';
}

/** The message businesses see right now, or null. */
export function showingNotice(notice: Notice, now: number): string | null {
  return noticeState(notice, now) === 'showing' ? notice.message : null;
}
