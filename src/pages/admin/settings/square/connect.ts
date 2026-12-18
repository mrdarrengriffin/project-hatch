import type { APIRoute } from 'astro';
import { ctxFrom } from '~/server/context';
import { AppError } from '~/server/errors';
import { connectUrl } from '~/modules/payments/connections';
import { currentBrand } from '~/modules/tenancy/service';

/** Owner taps Connect Square on a brand: off to Square to approve Hatch (owners only: /admin/settings is guarded). */
export const GET: APIRoute = async ({ locals, url, redirect }) => {
  const ctx = ctxFrom(locals);
  // One brand per business for now (D35); the connection is stored against it.
  const brandId = (await currentBrand(ctx)).id;
  const environment = url.searchParams.get('env') === 'sandbox' ? 'sandbox' : 'production';
  try {
    return redirect(await connectUrl(ctx, brandId, 'square', environment, url.origin), 303);
  } catch (err) {
    const message = err instanceof AppError ? err.message : 'Could not start connecting to Square.';
    return redirect(`/admin/settings/payments?error=${encodeURIComponent(message)}`, 303);
  }
};
