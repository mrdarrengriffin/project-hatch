import type { APIRoute } from 'astro';
import { ctxFrom } from '~/server/context';
import { DEVICE_COOKIE, deviceByToken } from '~/modules/devices/service';
import { kioskBadge } from '~/modules/orders/waiting';
import { orderingState } from '~/modules/sessions/service';

/**
 * The busy badge for the calling kiosk's brand (#16), fetched when the queue moves. Only an active kiosk may ask, and
 * it only gets the badge's words and level, or null when there's nothing to show.
 */
export const GET: APIRoute = async ({ locals, cookies }) => {
  const ctx = ctxFrom(locals);
  const device = await deviceByToken(ctx.db, ctx.tenantId, cookies.get(DEVICE_COOKIE)?.value);
  if (!device || device.kind !== 'kiosk' || device.status !== 'active' || !device.brandId) return new Response(null, { status: 403 });
  const ordering = await orderingState(ctx, device.brandId);
  const badge = await kioskBadge(ctx, device.brandId, ordering.session?.locationId);
  return Response.json({ badge }, { headers: { 'Cache-Control': 'no-store' } });
};
