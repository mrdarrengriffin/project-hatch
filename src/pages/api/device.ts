import type { APIRoute } from 'astro';
import { ctxFrom } from '~/server/context';
import { DEVICE_COOKIE, deviceByToken, touchDevice } from '~/modules/devices/service';

/**
 * The tablet checks in (every 30 s): keeps "last seen" current and tells it whether it is waiting, active,
 * offline or gone (removed or rejected), so it can switch screens. Public: it only describes the caller's device.
 */
export const GET: APIRoute = async ({ locals, cookies }) => {
  const ctx = ctxFrom(locals);
  const device = await deviceByToken(ctx.db, ctx.tenantId, cookies.get(DEVICE_COOKIE)?.value);
  if (device && device.status !== 'pending') await touchDevice(ctx.db, device);
  return Response.json(
    device ? { status: device.status, name: device.name, code: device.pairingCode } : { status: 'none' },
    { headers: { 'Cache-Control': 'no-store' } },
  );
};
