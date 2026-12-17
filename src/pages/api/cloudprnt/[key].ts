import type { APIRoute } from 'astro';
import { ctxFrom } from '~/server/context';
import { parsePoll, pollResponse, renderJob } from '~/providers/printers/star/cloudprnt';
import { checkPrinterKey, finishJob, printerByMac, printerPolled, takeJob } from '~/modules/printing/service';
import { reportProblem } from '~/modules/problems/service';

/**
 * Star CloudPRNT endpoint (D33). Printers are set up to poll `/api/cloudprnt/<printer key>` on the business's
 * address: POST to ask for work, GET to fetch a job, DELETE to report how it printed. Public, but useless without
 * the key, and a new printer must still be accepted on the KDS before it prints orders.
 */

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export const POST: APIRoute = async ({ locals, params, request }) => {
  const ctx = ctxFrom(locals);
  if (!(await checkPrinterKey(ctx, params.key ?? ''))) return json({ jobReady: false }, 404);
  const poll = parsePoll(await request.json().catch(() => null));
  if (!poll) return json({ jobReady: false }, 400);
  try {
    const { device, job } = await printerPolled(ctx, poll);
    return json(pollResponse(job?.id ?? null, device.info));
  } catch (err) {
    await reportProblem(ctx.db, ctx.tenantId, 'printing', 'A printer poll failed', err);
    return json({ jobReady: false });
  }
};

export const GET: APIRoute = async ({ locals, params, url }) => {
  const ctx = ctxFrom(locals);
  if (!(await checkPrinterKey(ctx, params.key ?? ''))) return new Response(null, { status: 404 });
  const printer = await printerByMac(ctx, url.searchParams.get('mac') ?? '');
  if (!printer) return new Response(null, { status: 404 });
  // Printers told to use GET for confirming send `delete` with the result.
  if (url.searchParams.has('delete')) {
    await finishJob(ctx, printer, url.searchParams.get('token'), url.searchParams.get('code') ?? '');
    return new Response(null, { status: 200 });
  }
  const job = await takeJob(ctx, printer, url.searchParams.get('token'));
  if (!job) return new Response(null, { status: 404 });
  const { contentType, body, headers } = renderJob(job.document, printer.info, url.searchParams.get('type'));
  return new Response(body as Uint8Array<ArrayBuffer>, { headers: { ...headers, 'Content-Type': contentType, 'Cache-Control': 'no-store' } });
};

export const DELETE: APIRoute = async ({ locals, params, url }) => {
  const ctx = ctxFrom(locals);
  if (!(await checkPrinterKey(ctx, params.key ?? ''))) return new Response(null, { status: 404 });
  const printer = await printerByMac(ctx, url.searchParams.get('mac') ?? '');
  if (printer) await finishJob(ctx, printer, url.searchParams.get('token'), url.searchParams.get('code') ?? '');
  return new Response(null, { status: 200 });
};
