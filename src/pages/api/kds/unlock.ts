import type { APIRoute } from 'astro';
import { ctxFrom } from '~/server/context';
import { AppError } from '~/server/errors';
import { unlockKds } from '~/modules/staff/service';

/** The KDS's lock screen sends the screen PIN (D43). Paired KDS only (middleware); wrong PINs are counted. */
export const POST: APIRoute = async ({ locals, request }) => {
  const ctx = ctxFrom(locals);
  const { pin } = ((await request.json().catch(() => ({}))) ?? {}) as { pin?: unknown };
  if (typeof pin !== 'string' || !/^\d{4,6}$/.test(pin)) return Response.json({ error: 'Enter the 4 to 6 digit PIN.' }, { status: 400 });
  try {
    await unlockKds(ctx, locals.device!, pin);
  } catch (e) {
    if (e instanceof AppError) return Response.json({ error: e.message }, { status: 403 });
    throw e;
  }
  return new Response(null, { status: 204 });
};
