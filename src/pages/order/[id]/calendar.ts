import type { APIRoute } from 'astro';
import { calendarFile, googleCalendarLink, REMIND_BEFORE } from '~/modules/orders/calendar';
import { formatPence } from '~/modules/catalogue/pricing/price-basket';
import { bookedForCustomer } from '~/modules/orders/service';
import { isLang, translate } from '~/modules/kiosk/words';
import { slotSettings } from '~/modules/settings/groups';
import { getSettings } from '~/modules/settings/service';
import { getBrand, getLocation } from '~/modules/tenancy/service';
import { ctxFrom } from '~/server/context';

/**
 * A phone order's collection time as a calendar event (#59, D89), in the customer's language. `before` is the alert, in
 * minutes. `to=google` opens Google Calendar instead. The order's id is the only key, as on its page.
 */
export const GET: APIRoute = async ({ params, locals, url }) => {
  const ctx = ctxFrom(locals);
  const found = /^[0-9a-f-]{36}$/.test(params.id ?? '') ? await bookedForCustomer(ctx, params.id!) : null;
  const settings = found && (await getSettings(ctx, slotSettings));
  if (!found || !settings?.offerReminder) return new Response('Not found', { status: 404 });
  const { order, moves } = found;
  const [brand, place] = await Promise.all([getBrand(ctx, order.brandId), order.locationId ? getLocation(ctx, order.locationId) : null]);
  const asked = Number(url.searchParams.get('before'));
  const lang = url.searchParams.get('lang') ?? '';
  const tr = (s: string) => translate(isLang(lang) ? lang : 'en', s);
  const start = order.collectAt!.getTime();
  const event = {
    uid: `${order.id}@${url.hostname}`,
    version: moves,
    start,
    end: start + Number(settings.lengthMinutes) * 60_000,
    title: `${tr(`Collect order ${order.number ?? ''}`.trim())} · ${brand.name}`,
    place: place ? [place.name, place.address].filter(Boolean).join(', ') : '',
    notes: order.paymentState === 'awaiting_payment' ? tr(`Pay ${formatPence(order.totalPence)} at the window`) : '',
    url: `${url.origin}/order/${order.id}`,
    remindBefore: REMIND_BEFORE.find((m) => m === asked) ?? 20,
    now: Date.now(),
  };
  if (url.searchParams.get('to') === 'google') return new Response(null, { status: 302, headers: { location: googleCalendarLink(event), 'cache-control': 'no-store' } });
  return new Response(calendarFile(event), {
    // Shown, not downloaded: an iPhone then offers to add it straight away.
    headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': `inline; filename="order-${order.number ?? 'time'}.ics"`, 'cache-control': 'no-store' },
  });
};
