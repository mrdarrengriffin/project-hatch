import type { APIRoute } from 'astro';
import { PHONE_ORDERS_COOKIE, readOrderIds } from '~/modules/orders/phone-rules';
import { phonesOwnOrders } from '~/modules/orders/service';
import { ctxFrom } from '~/server/context';

/** Where the Home Screen icon opens (#59): an order still on its way, or else the menu. */
export const GET: APIRoute = async ({ locals, url, cookies, redirect }) => {
  const added = url.searchParams.get('order') ?? '';
  const ids = [...new Set([...readOrderIds(cookies.get(PHONE_ORDERS_COOKIE)?.value), ...(/^[0-9a-f-]{36}$/.test(added) ? [added] : [])])];
  const [latest] = await phonesOwnOrders(ctxFrom(locals), ids);
  return redirect(latest ? `/order/${latest.order.id}?from=home` : '/order', 302);
};
