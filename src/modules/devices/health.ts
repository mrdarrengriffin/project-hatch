import { providerOf } from '~/providers/printers';
import { healthProblem, LOW_BATTERY } from '~/providers/payments/health';
import type { Device } from './service';

/** A device counts as online when it was seen this recently (kiosks check in every 30 s, printers poll every few). */
export const ONLINE_WITHIN_MS = 90_000;

export function isOnline(d: Pick<Device, 'lastSeenAt'>, now = Date.now()): boolean {
  return !!d.lastSeenAt && now - d.lastSeenAt.getTime() < ONLINE_WITHIN_MS;
}

/**
 * One status per device (D41): what the KDS, Devices and Today all show, so they agree. `ok` is working; `warn`
 * needs attention soon (paper low, battery low); `bad` stops it working (out of paper, disconnected); `off` is
 * expected (taken offline, card paused, or switched off while the business isn't trading). Silence while closed: a
 * kiosk switched off at the end of the day isn't a problem.
 */
export type Level = 'ok' | 'warn' | 'bad' | 'off';
export interface DeviceState {
  level: Level;
  text: string;
}

export interface StateOptions {
  /** Ordering is open or paused: devices are expected to be on. */
  trading: boolean;
  now?: number;
}

const clock = (d: Date) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' });

function notSeen(d: Device, o: StateOptions): DeviceState {
  if (d.info?.fromAdmin) return { level: 'off', text: 'Closed' };
  if (!d.lastSeenAt) return { level: o.trading ? 'warn' : 'off', text: 'Never connected' };
  return o.trading ? { level: 'bad', text: `Not responding since ${clock(d.lastSeenAt)}` } : { level: 'off', text: `Off since ${clock(d.lastSeenAt)}` };
}

export function kioskState(k: Device, o: StateOptions): DeviceState {
  if (k.status === 'offline') return { level: 'off', text: 'Taken offline' };
  const closed = !k.info?.fromAdmin && k.info?.report?.closedAt;
  if (closed && !isOnline(k, o.now)) return { level: o.trading ? 'bad' : 'off', text: `Kiosk closed at ${clock(new Date(closed))}` };
  if (!isOnline(k, o.now)) return notSeen(k, o);
  const r = k.info?.report;
  if (r && r.battery !== null && r.battery <= LOW_BATTERY && r.charging === false) return { level: 'warn', text: `Battery ${r.battery}%: plug it in` };
  return { level: 'ok', text: 'Online' };
}

export function printerState(p: Device, o: StateOptions): DeviceState {
  if (p.status === 'offline') return { level: 'off', text: 'Taken offline' };
  if (!isOnline(p, o.now)) return notSeen(p, o);
  const problem = providerOf(p.info).describe(p.info).problem;
  return problem ? { level: problem.kind, text: problem.text } : { level: 'ok', text: 'Online' };
}

export function terminalState(t: Device): DeviceState {
  if (t.status !== 'active') return { level: 'warn', text: 'Waiting for its code' };
  if (t.info?.paused) return { level: 'off', text: 'Card paused' };
  const problem = healthProblem(t.info?.health);
  if (problem) return { level: problem.kind, text: problem.text };
  // A standalone card machine has no link to Hatch (no provider id): it's simply ready.
  return { level: 'ok', text: t.info?.health ? 'Online' : t.externalId ? 'Paired' : 'Ready' };
}

/** The worst of several: what a summary line shows. */
export function worst(states: DeviceState[]): Level {
  for (const l of ['bad', 'warn', 'ok', 'off'] as const) if (states.some((s) => s.level === l)) return l;
  return 'off';
}

export interface DeviceSummary {
  /** How many need attention (warn or bad). */
  needing: number;
  overall: Level;
  summary: string;
}

/** The line for a set of device states. */
export function summarise(states: DeviceState[]): DeviceSummary {
  const needing = states.filter((s) => s.level === 'warn' || s.level === 'bad').length;
  const overall = worst(states);
  const summary = !states.length
    ? 'No devices yet'
    : needing
      ? `${needing} need${needing === 1 ? 's' : ''} attention`
      : overall === 'off'
        ? 'All switched off'
        : 'All working';
  return { needing, overall, summary };
}

/** Tablets and phones: the only devices whose battery is worth showing (desktop browsers report a pretend one). */
export function hasBattery(os: string | null): boolean {
  return !!os && /^(Android|iPadOS)/.test(os);
}

/** A tablet's model code with its maker, where the code says (Samsung SM-, Lenovo TB-). */
export function tabletName(model: string | null | undefined): string | null {
  if (!model) return null;
  if (/^SM-/.test(model)) return `Samsung ${model}`;
  if (/^TB-/.test(model)) return `Lenovo ${model}`;
  return model;
}

/** Short browser and OS names from a user agent, for the kiosk's details. */
export function describeAgent(ua: string): { browser: string | null; os: string | null } {
  const os = /Android ([\d.]+)/.exec(ua)?.[0] ?? (/iPad|iPhone/.test(ua) ? `iPadOS ${/OS ([\d_]+)/.exec(ua)?.[1]?.replace(/_/g, '.') ?? ''}`.trim() : /Windows NT/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : null);
  const browser = /Edg\/([\d]+)/.test(ua)
    ? `Edge ${/Edg\/([\d]+)/.exec(ua)![1]}`
    : /Chrome\/([\d]+)/.test(ua)
      ? `Chrome ${/Chrome\/([\d]+)/.exec(ua)![1]}`
      : /Firefox\/([\d]+)/.test(ua)
        ? `Firefox ${/Firefox\/([\d]+)/.exec(ua)![1]}`
        : /Version\/([\d.]+).*Safari/.test(ua)
          ? `Safari ${/Version\/([\d.]+)/.exec(ua)![1]}`
          : null;
  return { browser, os };
}
