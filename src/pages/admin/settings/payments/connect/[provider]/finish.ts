import type { APIRoute } from 'astro';
import { ctxFrom } from '~/server/context';
import { AppError } from '~/server/errors';
import { finishConnect } from '~/modules/payments/connections';
import { reportProblem } from '~/modules/problems/service';

/** Back from a card provider, on the business's own address: connects the account for the owner who started it (D75). */
export const GET: APIRoute = async ({ locals, url, params, redirect }) => {
  const ctx = ctxFrom(locals);
  try {
    return redirect(await finishConnect(ctx, params.provider ?? '', url.searchParams), 303);
  } catch (err) {
    await reportProblem(ctx.db, ctx.tenantId, 'payments', 'Connecting a payment account failed', err);
    const message = err instanceof AppError ? err.message : 'Connecting failed. Please try again.';
    return redirect(`/admin/settings/payments?error=${encodeURIComponent(message)}`, 303);
  }
};
