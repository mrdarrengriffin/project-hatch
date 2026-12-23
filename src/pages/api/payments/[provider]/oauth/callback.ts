import type { APIRoute } from 'astro';
import { getDb } from '~/server/db';
import { AppError } from '~/server/errors';
import { connectStateTenant, returnToBusiness } from '~/modules/payments/connections';
import { reportProblem } from '~/modules/problems/service';

/**
 * A payment provider sends a business owner here after they approve (or decline) Hatch: the one return address
 * registered with the provider, on the platform host (`auth.<domain>`), shared by every business. The signed `state`
 * says which business it was for; we send them on to that business's own address, where the owner who started it is
 * signed in and it is finished (D75).
 */
export const GET: APIRoute = async ({ url, params, redirect }) => {
  try {
    return redirect(await returnToBusiness(params.provider ?? '', url.searchParams), 303);
  } catch (err) {
    // Only for a link Hatch made: anyone can open this address with made-up details.
    const tenantId = await connectStateTenant(url.searchParams);
    if (tenantId) await reportProblem(getDb(), tenantId, 'payments', 'Connecting a payment account failed', err);
    const message = err instanceof AppError ? err.message : 'Connecting failed. Please try again from the admin.';
    const safe = message.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    return new Response(`<!doctype html><meta charset="utf-8"><title>Payments</title><p style="font:16px system-ui;margin:2rem">${safe}</p>`, {
      status: 400,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }
};
