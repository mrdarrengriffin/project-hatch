import { fromLondonInput } from '~/server/time';
import { AI_FEATURES, AI_MODELS } from './catalogue';
import type { AiGenerationStatus } from './schema';

/**
 * AI usage and costs for the Console (issue #12): runs from `ai_generations`, counted by business and feature and by
 * model, over one London calendar month. Costs are what the gateway billed us, in millionths of a US dollar.
 */

/** One group from the database: runs of one feature on one model for one business, ending one way. */
export interface UsageGroup {
  tenantId: string;
  feature: string;
  model: string;
  status: AiGenerationStatus;
  runs: number;
  costMicros: number;
  /** Runs that made gateway requests whose cost isn't known (yet, or ever if the logs were gone). */
  unpriced: number;
}

export interface UsageTotals {
  runs: number;
  /** Results staff chose. */
  used: number;
  /** Results staff didn't choose, or haven't decided on yet. */
  notUsed: number;
  /** Turned away by the photo check, or the model didn't answer. */
  refused: number;
  failed: number;
  costMicros: number;
  unpriced: number;
}

export interface UsageRow<K> extends UsageTotals {
  key: K;
}

export interface UsageSummary {
  totals: UsageTotals;
  byBusinessFeature: UsageRow<{ tenantId: string; feature: string }>[];
  byModel: UsageRow<string>[];
}

const empty = (): UsageTotals => ({ runs: 0, used: 0, notUsed: 0, refused: 0, failed: 0, costMicros: 0, unpriced: 0 });

function add(t: UsageTotals, g: UsageGroup): void {
  t.runs += g.runs;
  t.costMicros += g.costMicros;
  t.unpriced += g.unpriced;
  if (g.status === 'used') t.used += g.runs;
  else if (g.status === 'ready' || g.status === 'discarded') t.notUsed += g.runs;
  else if (g.status === 'refused') t.refused += g.runs;
  else if (g.status === 'failed') t.failed += g.runs; // one still being made is only a run
}

/** Dearest first, then most runs. */
const byCost = <K>(a: UsageRow<K>, b: UsageRow<K>) => b.costMicros - a.costMicros || b.runs - a.runs;

export function summariseUsage(groups: readonly UsageGroup[]): UsageSummary {
  const totals = empty();
  const pairs = new Map<string, UsageRow<{ tenantId: string; feature: string }>>();
  const models = new Map<string, UsageRow<string>>();
  for (const g of groups) {
    add(totals, g);
    const pairKey = `${g.tenantId}\u0000${g.feature}`;
    let pair = pairs.get(pairKey);
    if (!pair) pairs.set(pairKey, (pair = { key: { tenantId: g.tenantId, feature: g.feature }, ...empty() }));
    add(pair, g);
    let model = models.get(g.model);
    if (!model) models.set(g.model, (model = { key: g.model, ...empty() }));
    add(model, g);
  }
  return { totals, byBusinessFeature: [...pairs.values()].sort(byCost), byModel: [...models.values()].sort(byCost) };
}

/** What each photo staff kept cost, counting the runs they didn't keep; null when none were kept. */
export function costPerUsed(t: UsageTotals): number | null {
  return t.used ? Math.round(t.costMicros / t.used) : null;
}

/** Millionths of a dollar → "$0.42"; under a cent shows "<$0.01" rather than "$0.00". */
export function formatUsd(micros: number): string {
  if (micros > 0 && micros < 5_000) return '<$0.01';
  return `$${(micros / 1_000_000).toFixed(2)}`;
}

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** The London month a moment falls in, as YYYY-MM. */
export function londonMonth(at: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit' }).format(at);
}

/** A month from the address (`?month=2026-11`), or the current one when it's missing or not a month. */
export function pickMonth(value: string | null, now: Date = new Date()): string {
  return value && MONTH.test(value) ? value : londonMonth(now);
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** A London month as UTC times: from its first midnight up to (not including) the next month's. */
export function monthRange(month: string): { from: Date; to: Date } {
  const start = (m: string) => new Date(fromLondonInput(`${m}-01T00:00`)!);
  return { from: start(month), to: start(shiftMonth(month, 1)) };
}

export function monthName(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)));
}

/** Names for ids that may have left the catalogue since the run. */
export const featureName = (id: string) => AI_FEATURES.find((f) => f.id === id)?.name ?? id;
export const modelName = (id: string) => AI_MODELS.find((m) => m.id === id)?.name ?? id;
