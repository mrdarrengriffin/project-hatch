import { hasFeature } from '~/modules/features/service';
import { getSettings } from '~/modules/settings/service';
import { orderingSettings, phoneSettings } from '~/modules/settings/groups';
import { orderingState, type OrderingState } from '~/modules/sessions/service';
import { currentBrand } from '~/modules/tenancy/service';
import type { Ctx } from '~/server/context';

export * from './phone-rules';

/**
 * Phone ordering (#29, D64): can a customer who scanned the QR poster order now? Only when the business has the feature
 * and has switched it on, and the truck is trading: a session is open (staff opened ordering, or the kiosk took an
 * order). Unlike the kiosk, a phone never opens trading itself: the poster can be scanned from anywhere.
 */
export type PhoneClosedReason = 'off' | 'paused' | 'closed' | 'notTrading';

export interface PhoneOrdering {
  brand: Awaited<ReturnType<typeof currentBrand>>;
  state: OrderingState;
  /** Why it can't take orders now, or null when it can. */
  closed: PhoneClosedReason | null;
  /** What to tell the customer when closed. */
  message: string;
}

export async function phoneOrdering(ctx: Ctx): Promise<PhoneOrdering> {
  const brand = await currentBrand(ctx);
  const [has, phone, state] = await Promise.all([hasFeature(ctx, 'phone'), getSettings(ctx, phoneSettings), orderingState(ctx, brand.id)]);
  const cfg = await getSettings(ctx, orderingSettings, { brandId: brand.id, locationId: state.session?.locationId ?? undefined });
  const closed: PhoneClosedReason | null = !has || !phone.enabled ? 'off' : state.state === 'paused' ? 'paused' : state.state === 'closed' ? 'closed' : !state.session ? 'notTrading' : null;
  const message =
    closed === 'off' ? 'We’re not taking orders on phones. Please order at the hatch.'
    : closed === 'paused' ? cfg.pauseMessage
    : closed === 'closed' ? cfg.closedMessage
    : closed === 'notTrading' ? 'We’re not open for orders yet. Try again when we’re trading.'
    : '';
  return { brand, state, closed, message };
}
