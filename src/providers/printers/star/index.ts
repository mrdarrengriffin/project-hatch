import type { PrinterData, PrinterProvider, PrinterSummary } from '../types';
import { columnsFor, parsePoll, pollResponse, printerProblem, renderJob, updateInfo, type StarInfo } from './cloudprnt';

/**
 * Star printers over CloudPRNT (D33): the printer polls `/api/printers/star/<printer key>` (or the older
 * `/api/cloudprnt/<printer key>`) with a POST to ask for work, GETs the job, then DELETEs to say how it printed.
 * Protocol details: `cloudprnt.ts` and `docs/printing.md`.
 */

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const star = (data: PrinterData | null) => data as StarInfo | null;

/** CloudPRNT results: "200 OK" when printed; older firmware may send just "OK". */
const printed = (code: string) => code.startsWith('2') || code === 'OK';

export function describeStar(data: PrinterData | null): PrinterSummary {
  const i = star(data);
  return {
    model: i?.clientType ?? null,
    firmware: i?.clientVersion ?? null,
    paperWidthMm: i?.paperWidthMm ?? null,
    columns: columnsFor(i),
    accessories: [i?.accessories?.display && 'customer display', i?.accessories?.scanner && 'barcode scanner'].filter((x): x is string => !!x),
    problem: printerProblem(i?.status),
  };
}

export const starPrinters: PrinterProvider = {
  id: 'star',
  name: 'Star CloudPRNT',
  capabilities: {
    connects: 'printer-calls',
    paperWidthsMm: [58, 80],
    logo: true,
    buzzer: true,
    cashDrawer: true,
    cut: true,
    status: true,
    claim: 'printed-code',
  },
  setup: {
    kind: 'address',
    steps: ['Open the printer’s settings and turn on CloudPRNT.', 'Set the server address to the address below.', 'Set it to check every 5 seconds.'],
  },
  describe: describeStar,

  async handle(request, hooks) {
    const url = new URL(request.url);
    if (request.method === 'POST') {
      const poll = parsePoll(await request.json().catch(() => null));
      if (!poll) return json({ jobReady: false }, 400);
      try {
        const { data, job } = await hooks.checkedIn(poll.mac, (info) => updateInfo(star(info), poll));
        return json(pollResponse(job?.id ?? null, star(data)));
      } catch (err) {
        await hooks.problem('A printer poll failed', err);
        return json({ jobReady: false });
      }
    }
    const mac = (url.searchParams.get('mac') ?? '').toLowerCase();
    const token = url.searchParams.get('token');
    const code = url.searchParams.get('code') ?? '';
    // Printers told to confirm with GET send `delete` with the result.
    if (request.method === 'DELETE' || (request.method === 'GET' && url.searchParams.has('delete'))) {
      await hooks.finishJob(mac, token, printed(code), code);
      return new Response(null, { status: 200 });
    }
    if (request.method !== 'GET') return new Response(null, { status: 405 });
    const taken = await hooks.takeJob(mac, token);
    if (!taken) return new Response(null, { status: 404 });
    let rendered;
    try {
      rendered = renderJob(taken.job.document, star(taken.data), url.searchParams.get('type'));
    } catch (err) {
      // Rendering is the same every time: fail the job now so the ones behind it print (#51).
      await hooks.dropJob(mac, taken.job.id, 'Couldn’t be laid out for this printer', err);
      return new Response(null, { status: 404 });
    }
    const { contentType, body, headers } = rendered;
    return new Response(body as Uint8Array<ArrayBuffer>, { headers: { ...headers, 'Content-Type': contentType, 'Cache-Control': 'no-store' } });
  },
};
