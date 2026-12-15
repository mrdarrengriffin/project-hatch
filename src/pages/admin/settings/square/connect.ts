import type { APIRoute } from 'astro';
import { ctxFrom } from '~/server/context';
import { AppError } from '~/server/errors';
import { connectUrl } from '~/modules/payments/connections';

/** Owner taps Connect Square on a brand: off to Square to approve Hatch (owners only: /admin/settings is guarded). */
export const GET: APIRoute = async ({ locals, url, redirect }) => {
  const ctx = ctxFrom(locals);
  const brandId = url.searchParams.get('brand') ?? '';
  const environment = url.searchParams.get('env') === 'sandbox' ? 'sandbox' : 'production';
  try {
    return redirect(await connectUrl(ctx, brandId, environment, url.origin), 303);
  } catch (err) {
    const message = err instanceof AppError ? err.message : 'Could not start connecting to Square.';
    return redirect(`/admin/settings/square?error=${encodeURIComponent(message)}`, 303);
  }
};
