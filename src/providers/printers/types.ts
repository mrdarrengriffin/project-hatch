import type { PrintDocument } from './document';

/**
 * What core needs from a printer provider (D33, mirroring payments in D49). A provider (`src/providers/printers/<id>/`)
 * is a make of printer and the way it talks to Hatch. Core builds a printer-neutral `PrintDocument`; the provider lays
 * it out for its printers, speaks their protocol, and describes what they report in neutral words. Core never reads a
 * provider's own fields. Plan: `docs/providers.md` ("Printers").
 */

export type PrinterProviderId = 'star';

export interface PrinterCapabilities {
  /** How jobs reach the printer: it calls Hatch for work, Hatch sends to it, or a relay on the truck's network does. */
  connects: 'printer-calls' | 'hatch-sends' | 'relay';
  /** Paper widths its printers take, in mm. */
  paperWidthsMm: number[];
  logo: boolean;
  buzzer: boolean;
  cashDrawer: boolean;
  cut: boolean;
  /** Reports problems such as paper out or cover open. */
  status: boolean;
  /** How a new printer joins: it prints a code that staff accept on the KDS. */
  claim: 'printed-code';
}

/**
 * What a printer has told Hatch, kept on its device row (`devices.info`). Only its provider reads the fields;
 * `printerProvider` says whose they are (rows without it are Star's, from before providers).
 */
export interface PrinterData {
  printerProvider?: PrinterProviderId;
  [field: string]: unknown;
}

/**
 * How staff set up one of a make's printers. Each make works its own way, and Devices and the KDS show whichever
 * kind it declares. `address`: the printer calls Hatch, so staff enter Hatch's address (shown after the steps) in
 * the printer's settings. A make that connects differently brings its own kind with its provider, for example an
 * account to sign in to and then choose its printers from (as card providers do), or a relay to install on the
 * truck's network.
 */
export type PrinterSetup = { kind: 'address'; steps: string[] };

/** A printer in neutral words, for Devices, the KDS and the health board. */
export interface PrinterSummary {
  /** e.g. "Star mC-Print2"; null until the printer says. */
  model: string | null;
  firmware: string | null;
  paperWidthMm: number | null;
  /** Characters a line of normal text, for laying out documents such as the test slip. */
  columns: number;
  /** Accessories plugged into it, e.g. "customer display". */
  accessories: string[];
  /** What staff need to do, if anything: `warn` still prints (paper low), `bad` stops it (out of paper). */
  problem: { kind: 'warn' | 'bad'; text: string } | null;
}

/** A job core hands the provider to print. */
export interface PrinterJob {
  id: string;
  document: PrintDocument;
}

/**
 * What core does for a provider's protocol, for one business (the printer key is already checked). Printers are
 * named by the provider's own id for them (a MAC address for Star).
 */
export interface PrinterHooks {
  /**
   * A printer checked in. `update` folds what it said into what Hatch knows (null for a printer Hatch hasn't seen,
   * which then asks to join). Returns what Hatch now knows and the job it should print next, if any.
   */
  checkedIn(printerId: string, update: (data: PrinterData | null) => PrinterData): Promise<{ data: PrinterData; job: PrinterJob | null }>;
  /** The printer fetches a job: the one named, else its next. Null when there's nothing for it. */
  takeJob(printerId: string, jobId: string | null): Promise<{ data: PrinterData; job: PrinterJob } | null>;
  /** The printer says how a job went; a failure is tried again a few times. */
  finishJob(printerId: string, jobId: string | null, ok: boolean, result: string): Promise<void>;
  /** A job that can't be printed at all (it won't render): failed now, not tried again, and reported (#51). */
  dropJob(printerId: string, jobId: string, reason: string, err: unknown): Promise<void>;
  /** Keep a failure for the health board (it never stops printing). */
  problem(message: string, err: unknown): Promise<void>;
}

export interface PrinterProvider {
  id: PrinterProviderId;
  /** The make, as staff know it. */
  name: string;
  capabilities: PrinterCapabilities;
  setup: PrinterSetup;
  describe(data: PrinterData | null): PrinterSummary;
  /** The provider's protocol, for printers that call Hatch: one HTTP request in, its answer out. */
  handle(request: Request, hooks: PrinterHooks): Promise<Response>;
}
