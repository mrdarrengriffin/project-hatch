import { hasFeature } from '~/modules/features/service';
import { getSettings } from '~/modules/settings/service';
import { orderingSettings, phoneSettings } from '~/modules/settings/groups';
import { orderingState, type OrderingState } from '~/modules/sessions/service';
import { currentBrand } from '~/modules/tenancy/service';
import type { Ctx } from '~/server/context';
import { and, eq } from 'drizzle-orm';
import { devices } from '~/db/schema';

export * from './phone-rules';

/**
 * Phone ordering (#29, D64): can a customer who scanned the QR poster order now? Only when the business has the feature
 * and has switched it on, and the truck is trading: a session is open (staff opened ordering, or the kiosk took an
 * order). Unlike the kiosk, a phone never opens trading itself: the poster can be scanned from anywhere.
 */
export type PhoneClosedReason = 'off' | 'paused' | 'closed' | 'notTrading' | 'kitchenQuiet';

/**
 * A brand with kitchen displays takes no phone orders once none has been seen for this long (#47): the truck has
 * probably packed up without pressing Close, and nobody would see the order.
 */
export const KITCHEN_QUIET_MS = 10 * 60_000;

export interface PhoneOrdering {
  brand: Awaited<ReturnType<typeof currentBrand>>;
  state: OrderingState;
  /** Why it can't take orders now, or null when it can. */
  closed: PhoneClosedReason | null;
  /** What to tell the customer when closed. */
  message: string;
  /** The owner's phone ordering settings (the limits on one order among them). */
  phone: Awaited<ReturnType<typeof getSettings<typeof phoneSettings>>>;
}

/** The brand has kitchen displays, and none has been seen lately. */
async function kitchenQuiet(ctx: Ctx, brandId: string): Promise<boolean> {
  const screens = await ctx.db
    .select({ lastSeenAt: devices.lastSeenAt })
    .from(devices)
    .where(and(eq(devices.tenantId, ctx.tenantId), eq(devices.brandId, brandId), eq(devices.kind, 'kds'), eq(devices.status, 'active')));
  return screens.length > 0 && screens.every((s) => !s.lastSeenAt || s.lastSeenAt.getTime() < Date.now() - KITCHEN_QUIET_MS);
}

/**
 * Phones are waiting for staff to open: phone ordering is on, but nobody has opened today. Kiosks can take orders (the
 * first opens trading), so "Open" alone would be wrong; the kitchen display offers "Open ordering" instead.
 */
export async function phonesWaiting(ctx: Ctx, state: OrderingState): Promise<boolean> {
  if (state.state !== 'open' || state.session) return false;
  const [has, phone] = await Promise.all([hasFeature(ctx, 'phone'), getSettings(ctx, phoneSettings)]);
  return has && phone.enabled;
}

export async function phoneOrdering(ctx: Ctx): Promise<PhoneOrdering> {
  const brand = await currentBrand(ctx);
  const [has, phone, state] = await Promise.all([hasFeature(ctx, 'phone'), getSettings(ctx, phoneSettings), orderingState(ctx, brand.id)]);
  const cfg = await getSettings(ctx, orderingSettings, { brandId: brand.id, locationId: state.session?.locationId ?? undefined });
  const closed: PhoneClosedReason | null =
    !has || !phone.enabled ? 'off'
    : state.state === 'paused' ? 'paused'
    : state.state === 'closed' ? 'closed'
    : !state.session ? 'notTrading'
    : (await kitchenQuiet(ctx, brand.id)) ? 'kitchenQuiet'
    : null;
  const message =
    closed === 'off' ? 'We’re not taking orders on phones. Please order at the hatch.'
    : closed === 'paused' ? cfg.pauseMessage
    : closed === 'closed' ? cfg.closedMessage
    : closed === 'notTrading' ? 'We’re not open for orders yet. Try again when we’re trading.'
    : closed === 'kitchenQuiet' ? 'We can’t take phone orders right now. Please order at the hatch.'
    : '';
  return { brand, state, closed, message, phone };
}
