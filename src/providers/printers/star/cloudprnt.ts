import type { PrintDocument } from '../document';
import type { PrinterData } from '../types';
import { renderStarPrnt, renderText, STARPRNT } from './starprnt';

/**
 * Star CloudPRNT, the HTTP protocol Star printers use to fetch jobs (D33). The printer polls with a POST every few
 * seconds; when we answer `jobReady`, it GETs the job in a media type it supports, prints, then DELETEs to report
 * the result. Everything here is pure: the API route handles storage through the printing module.
 */

/** What we learn about a printer from its polls; kept on the device row (only this provider reads it). */
export interface StarInfo extends PrinterData {
  /** e.g. "Star mC-Print2". */
  clientType?: string;
  clientVersion?: string;
  /** Media types the printer accepts. */
  encodings?: string[];
  /** Last status, e.g. "200 OK" or "410 Paper Empty". */
  status?: string;
  /** Paper and printable width in mm (PageInfo), e.g. 58 and 48. */
  paperWidthMm?: number;
  printWidthMm?: number;
  /** How often it polls, in seconds (GetPollInterval). */
  pollSeconds?: number;
  /** Accessories on its USB port, as the printer reports them in every poll. */
  accessories?: { display: boolean; scanner: boolean };
}

export interface Poll {
  mac: string;
  status: string;
  printing: boolean;
  /** Answers to info we asked for (ClientType, Encodings, ...); object answers (PageInfo) as JSON. */
  answers: Record<string, string>;
  accessories: { display: boolean; scanner: boolean };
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
      if (typeof a?.request === 'string' && a.result !== undefined) answers[a.request] = typeof a.result === 'object' ? JSON.stringify(a.result) : String(a.result);
    }
  }
  // e.g. "display": [{ "name": "MainDisplay", "status": { "connected": false } }], and the same for "barcodeReader".
  const connected = (v: unknown) => Array.isArray(v) && v.some((x) => (x as { status?: { connected?: unknown } })?.status?.connected === true);
  return {
    mac,
    status: decodeURIComponent(String(b.statusCode ?? '')),
    printing: b.printingInProgress === true,
    answers,
    accessories: { display: connected(b.display), scanner: connected(b.barcodeReader) },
  };
}

/** Fold a poll into what we know about the printer. */
export function updateInfo(info: StarInfo | null, poll: Poll): StarInfo {
  const next: StarInfo = { ...info, printerProvider: 'star', status: poll.status || info?.status, accessories: poll.accessories };
  if (poll.answers.ClientType) next.clientType = poll.answers.ClientType;
  if (poll.answers.ClientVersion) next.clientVersion = poll.answers.ClientVersion;
  if (poll.answers.Encodings) next.encodings = poll.answers.Encodings.split(';').map((s) => s.trim()).filter(Boolean);
  if (poll.answers.GetPollInterval && Number(poll.answers.GetPollInterval) > 0) next.pollSeconds = Number(poll.answers.GetPollInterval);
  if (poll.answers.PageInfo) {
    try {
      const p = JSON.parse(poll.answers.PageInfo) as { paperWidth?: string; printWidth?: string };
      if (Number(p.paperWidth) > 0) next.paperWidthMm = Number(p.paperWidth);
      if (Number(p.printWidth) > 0) next.printWidthMm = Number(p.printWidth);
    } catch {
      // Not JSON: older firmware; keep what we had.
    }
  }
  return next;
}

/** Ask the printer what it is once, so jobs use the right width and format and Devices can describe it. */
export function infoRequests(info: StarInfo | null): { request: string }[] | undefined {
  if (info?.clientType && info.encodings && info.printWidthMm && info.pollSeconds) return undefined;
  return [{ request: 'ClientType' }, { request: 'ClientVersion' }, { request: 'Encodings' }, { request: 'PageInfo' }, { request: 'GetPollInterval' }];
}

export function pollResponse(jobToken: string | null, info: StarInfo | null) {
  const clientAction = infoRequests(info);
  return {
    jobReady: !!jobToken,
    ...(jobToken ? { mediaTypes: [STARPRNT, 'text/plain'], jobToken, deleteMethod: 'DELETE' } : {}),
    ...(clientAction ? { clientAction } : {}),
  };
}

/** Characters per line: 58 mm printers (mC-Print2) fit 32, 80 mm ones 48. */
export function columnsFor(info: StarInfo | null): number {
  if (info?.printWidthMm) return info.printWidthMm <= 48 ? 32 : 48;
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
export function renderJob(doc: PrintDocument, info: StarInfo | null, type: string | null): { contentType: string; body: Uint8Array; headers: Record<string, string> } {
  const columns = columnsFor(info);
  const headers = jobHeaders(doc);
  if (type?.startsWith('text/plain')) return { contentType: 'text/plain; charset=utf-8', body: renderText(doc, columns), headers };
  // A StarPRNT job carries its own cut. Without this the printer adds its default cut at the end as well, and with
  // `none` alone it still feeds to the cutter (both seen on the mC-Print2). Plain text has no cut: it keeps the printer's.
  if (doc.blocks.some((b) => b.type === 'cut')) headers['X-Star-Cut'] = 'none; feed=false';
  return { contentType: STARPRNT, body: renderStarPrnt(doc, columns), headers };
}

const PROBLEMS: Record<string, string> = { '211': 'Paper low', '410': 'Out of paper', '420': 'Cover open' };

/** What a printer's status means for staff: paper low is a warning (it still prints); 4xx and 5xx stop it. */
export function printerProblem(status: string | undefined): { kind: 'warn' | 'bad'; text: string } | null {
  if (!status) return null;
  const code = status.slice(0, 3);
  if (code === '211') return { kind: 'warn', text: PROBLEMS[code]! };
  if (status.startsWith('2')) return null;
  return { kind: 'bad', text: PROBLEMS[code] ?? (status.replace(/^\d+\s*/, '') || status) };
}
