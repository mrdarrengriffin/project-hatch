import type { PrintDocument } from '../document';
import { renderStarPrnt, renderText, STARPRNT } from './starprnt';

/**
 * Star CloudPRNT, the HTTP protocol Star printers use to fetch jobs (D33). The printer polls with a POST every few
 * seconds; when we answer `jobReady`, it GETs the job in a media type it supports, prints, then DELETEs to report
 * the result. Everything here is pure: the API route handles storage through the printing module.
 */

/** What we learn about a printer from its polls; kept on the device row. */
export interface PrinterInfo {
  /** e.g. "Star mC-Print2". */
  clientType?: string;
  clientVersion?: string;
  /** Media types the printer accepts. */
  encodings?: string[];
  /** Last status, e.g. "200 OK" or "410 Paper Empty". */
  status?: string;
}

export interface Poll {
  mac: string;
  status: string;
  printing: boolean;
  /** Answers to info we asked for (ClientType, Encodings, ...). */
  answers: Record<string, string>;
}

const MAC = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i;

export function parsePoll(body: unknown): Poll | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const mac = String(b.printerMAC ?? '').toLowerCase();
  if (!MAC.test(mac)) return null;
  const answers: Record<string, string> = {};
  if (Array.isArray(b.clientAction)) {
    for (const a of b.clientAction as { request?: unknown; result?: unknown }[]) {
      if (typeof a?.request === 'string' && a.result !== undefined) answers[a.request] = String(a.result);
    }
  }
  return { mac, status: decodeURIComponent(String(b.statusCode ?? '')), printing: b.printingInProgress === true, answers };
}

/** Fold a poll into what we know about the printer. */
export function updateInfo(info: PrinterInfo | null, poll: Poll): PrinterInfo {
  const next: PrinterInfo = { ...info, status: poll.status || info?.status };
  if (poll.answers.ClientType) next.clientType = poll.answers.ClientType;
  if (poll.answers.ClientVersion) next.clientVersion = poll.answers.ClientVersion;
  if (poll.answers.Encodings) next.encodings = poll.answers.Encodings.split(';').map((s) => s.trim()).filter(Boolean);
  return next;
}

/** Ask the printer what it is once, so jobs use the right width and format. */
export function infoRequests(info: PrinterInfo | null): { request: string }[] | undefined {
  return info?.clientType && info.encodings ? undefined : [{ request: 'ClientType' }, { request: 'ClientVersion' }, { request: 'Encodings' }];
}

export function pollResponse(jobToken: string | null, info: PrinterInfo | null) {
  const clientAction = infoRequests(info);
  return {
    jobReady: !!jobToken,
    ...(jobToken ? { mediaTypes: [STARPRNT, 'text/plain'], jobToken, deleteMethod: 'DELETE' } : {}),
    ...(clientAction ? { clientAction } : {}),
  };
}

/** Characters per line: 58 mm printers (mC-Print2) fit 32, 80 mm ones 48. */
export function columnsFor(info: PrinterInfo | null): number {
  return /mC-Print2/i.test(info?.clientType ?? '') ? 32 : 48;
}

/**
 * Beeps and the cash drawer go in CloudPRNT job headers (StarPRNT itself has no buzzer command). A buzzer block
 * before anything printed rings at the start, any later one at the end; 1-3 beeps.
 */
export function jobHeaders(doc: PrintDocument): Record<string, string> {
  const h: Record<string, string> = {};
  const first = doc.blocks.findIndex((b) => b.type !== 'buzzer');
  doc.blocks.forEach((b, i) => {
    if (b.type !== 'buzzer') return;
    const times = String(Math.min(3, Math.max(1, b.times ?? 1)));
    if (first === -1 || i < first) h['X-Star-Buzzerstartpattern'] = times;
    else h['X-Star-Buzzerendpattern'] = times;
  });
  if (doc.openDrawer) h['X-Star-CashDrawer'] = 'end';
  // Lets StarPRNT jobs use these headers (firmware 3.5+); our job data never contains its own buzzer or drawer
  // commands, so nothing runs twice.
  if (Object.keys(h).length) h['X-Star-UseDeviceCommand'] = 'true';
  return h;
}

/** The job body in the media type the printer asked for (StarPRNT unless it asked for plain text), with headers. */
export function renderJob(doc: PrintDocument, info: PrinterInfo | null, type: string | null): { contentType: string; body: Uint8Array; headers: Record<string, string> } {
  const columns = columnsFor(info);
  const headers = jobHeaders(doc);
  if (type?.startsWith('text/plain')) return { contentType: 'text/plain; charset=utf-8', body: renderText(doc, columns), headers };
  return { contentType: STARPRNT, body: renderStarPrnt(doc, columns), headers };
}

/** A human label for a printer status, or null when all is well. */
export function statusProblem(status: string | undefined): string | null {
  if (!status || status.startsWith('2')) return null;
  const text = status.replace(/^\d+\s*/, '');
  return text || status;
}
