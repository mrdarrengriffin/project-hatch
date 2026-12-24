import { formatPence } from '~/modules/catalogue/pricing/price-basket';
import type { ReminderFacts } from './calendar';

/** A booked order's facts for its calendar reminder (#59). */
export function reminderFacts(
  order: { collectAt: Date | null; number: string | number | null; paymentState: string; totalPence: number },
  lengthMinutes: number,
  brand: string,
  place: { name: string; address: string | null } | null | undefined,
): ReminderFacts {
  const start = order.collectAt!.getTime();
  return {
    start,
    end: start + lengthMinutes * 60_000,
    number: String(order.number ?? ''),
    brand,
    place: place ? [place.name, place.address].filter(Boolean).join(', ') : '',
    pay: order.paymentState === 'awaiting_payment' ? `Pay ${formatPence(order.totalPence)} at the window` : '',
  };
}
