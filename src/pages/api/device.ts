import type { APIRoute } from 'astro';
import { z } from 'astro/zod';
import { ctxFrom } from '~/server/context';
import { DEVICE_COOKIE, deviceByToken, reportKiosk, touchDevice, type Device } from '~/modules/devices/service';
import { describeAgent } from '~/modules/devices/health';

/**
 * The tablet checks in (every 30 s): keeps "last seen" current and tells it whether it is waiting, active,
 * offline or gone (removed or rejected), so it can switch screens. Public: it only describes the caller's device.
 * A kiosk in use POSTs its report (battery, connection, what it's showing; D41); setup screens just GET.
 */
const reply = (device: Device | null) =>
  Response.json(device ? { status: device.status, name: device.name, code: device.pairingCode } : { status: 'none' }, { headers: { 'Cache-Control': 'no-store' } });

export const GET: APIRoute = async ({ locals, cookies }) => {
  const ctx = ctxFrom(locals);
  const device = await deviceByToken(ctx.db, ctx.tenantId, cookies.get(DEVICE_COOKIE)?.value);
  if (device && device.status !== 'pending') await touchDevice(ctx.db, device);
  return reply(device);
};

const Report = z.object({
  battery: z.number().int().min(0).max(100).nullable(),
  charging: z.boolean().nullable(),
  connection: z.string().max(20).nullable(),
  screen: z.string().max(20),
  view: z.enum(['welcome', 'menu', 'ordering', 'paying']),
  errors: z.number().int().min(0).max(100_000),
  lastError: z.string().max(200).nullable(),
});

export const POST: APIRoute = async ({ locals, cookies, request }) => {
  const ctx = ctxFrom(locals);
  const device = await deviceByToken(ctx.db, ctx.tenantId, cookies.get(DEVICE_COOKIE)?.value);
  const parsed = Report.safeParse(await request.json().catch(() => null));
  if (device?.kind === 'kiosk' && device.status === 'active' && parsed.success) {
    await reportKiosk(ctx, device, { ...parsed.data, ...describeAgent(request.headers.get('user-agent') ?? ''), reportedAt: new Date().toISOString() });
  } else if (device && device.status !== 'pending') await touchDevice(ctx.db, device);
  return reply(device);
};
