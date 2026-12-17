import type { APIRoute } from 'astro';
import { ctxFrom } from '~/server/context';
import { lockKds } from '~/modules/staff/service';

/** Lock this KDS now, from its menu (D43). It shows the lock screen until the screen PIN is entered. */
export const POST: APIRoute = async ({ locals }) => {
  await lockKds(ctxFrom(locals), locals.device!);
  return new Response(null, { status: 204 });
};
