import type { APIRoute } from 'astro';
import { getDb } from '~/server/db';
import { AppError } from '~/server/errors';
import { connectStateTenant, finishConnect } from '~/modules/payments/connections';
import { reportProblem } from '~/modules/problems/service';

/**
 * A payment provider sends a business owner here after they approve (or decline) Hatch: the one return address
 * registered with the provider, on the platform host (`auth.<domain>`), shared by every business. The signed `state`
 * says which business and brand it was for; we store the tokens there and send the owner back to their own admin.
 */
export const GET: APIRoute = async ({ url, params, redirect }) => {
  try {
    return redirect(await finishConnect(getDb(), params.provider ?? '', url.searchParams), 303);
  } catch (err) {
    await reportProblem(getDb(), await connectStateTenant(url.searchParams), 'payments', 'Connecting a payment account failed', err);
    const message = err instanceof AppError ? err.message : 'Connecting failed. Please try again from the admin.';
    const safe = message.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    return new Response(`<!doctype html><meta charset="utf-8"><title>Payments</title><p style="font:16px system-ui;margin:2rem">${safe}</p>`, {
      status: 400,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }
};
