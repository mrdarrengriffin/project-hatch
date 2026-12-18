import type { APIRoute } from 'astro';
import { ctxFrom } from '~/server/context';
import { AppError } from '~/server/errors';
import { paymentProvider } from '~/providers/payments';
import { connectUrl } from '~/modules/payments/connections';
import { currentBrand } from '~/modules/tenancy/service';

/** Owner taps Connect on a card provider: off to the provider to approve Hatch (owners only: /admin/settings is guarded). */
export const GET: APIRoute = async ({ locals, url, params, redirect }) => {
  const ctx = ctxFrom(locals);
  const provider = paymentProvider(params.provider ?? '');
  if (!provider) return redirect(`/admin/settings/payments?error=${encodeURIComponent('Hatch doesn’t support that card provider.')}`, 303);
  // One brand per business for now (D35); the connection is stored against it.
  const brandId = (await currentBrand(ctx)).id;
  const environment = url.searchParams.get('env') === 'sandbox' ? 'sandbox' : 'production';
  try {
    return redirect(await connectUrl(ctx, brandId, provider.id, environment, url.origin), 303);
  } catch (err) {
    const message = err instanceof AppError ? err.message : `Could not start connecting to ${provider.name}.`;
    return redirect(`/admin/settings/payments?error=${encodeURIComponent(message)}`, 303);
  }
};
