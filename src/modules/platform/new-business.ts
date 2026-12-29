import type { z } from 'astro/zod';
import { fieldsOf, readSettingsForm } from '~/modules/settings/form';
import { resolveSettings, type SettingsGroup } from '~/modules/settings/resolve';
import { sectionById, STOCK_PART, type SectionPart } from '~/modules/settings/sections';
import { cleanStartingFeatures } from '~/modules/features/inputs';
import type { FeatureId } from '~/modules/features/catalogue';
import { DEFAULT_REASONS, DEFAULT_STATUSES, DEFAULT_TAX_RATES } from '~/modules/tenancy/defaults';
import { reasonDefaults, statusDefaults, taxRateDefaults, type ReasonDefault, type StatusDefault, type TaxRateDefault } from './inputs';

/**
 * What a new business starts with (issue #12), set in the Console under Settings. Hatch's own values
 * (`tenancy/defaults.ts` and each setting's default) apply until the Console changes them. They're copied into the
 * business when it's added: changing them later doesn't touch existing businesses.
 */
export interface NewBusinessDefaults {
  statuses: StatusDefault[];
  reasons: ReasonDefault[];
  taxRates: TaxRateDefault[];
  /** Per settings group, only the fields that differ from Hatch's default. */
  settings: StartingSettings;
  /** The optional features it's given (D58); none unless the Console says. */
  features: FeatureId[];
}
export type StartingSettings = Record<string, Record<string, unknown>>;
export type DefaultsPart = keyof NewBusinessDefaults;

const fromSection = (id: string): SectionPart[] => {
  const section = sectionById(id)!;
  return section.parts.map((p) => ({ ...p, heading: `${section.label}: ${p.heading}` }));
};

/** The settings a new business can start with, headed as in the admin's Settings. Payments and access aren't here. */
export const STARTING_PARTS: SectionPart[] = [
  ...fromSection('business'),
  ...fromSection('kiosk'),
  ...fromSection('kitchen-display'),
  ...fromSection('pausing'),
  ...fromSection('printing'),
  { ...STOCK_PART, heading: 'Stock' },
];

/** Each group in `STARTING_PARTS`, with its fields there. */
export function startingGroups(): { group: SettingsGroup; keys: string[] }[] {
  const byId = new Map<string, { group: SettingsGroup; keys: string[] }>();
  for (const p of STARTING_PARTS) {
    const entry = byId.get(p.group.id) ?? { group: p.group, keys: [] };
    entry.keys.push(...p.keys);
    byId.set(p.group.id, entry);
  }
  return [...byId.values()];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Only the fields that differ from Hatch's default, so a new business stores as little as it can. */
export function differences(group: SettingsGroup, values: Record<string, unknown>): Record<string, unknown> {
  const hatch = group.schema.parse({}) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(values).filter(([key, value]) => !same(value, hatch[key])));
}

/**
 * The starting settings form (`SettingsForm`, fields named `<group>.<key>`): what differs from Hatch's defaults, or
 * the first field that isn't valid.
 */
export function startingFromForm(form: FormData): { settings: StartingSettings } | { problem: string } {
  const settings: StartingSettings = {};
  for (const { group, keys } of startingGroups()) {
    const raw = readSettingsForm(group, form, true, keys, `${group.id}.`);
    const shape = group.schema.shape as Record<string, z.ZodType>;
    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(raw)) {
      const parsed = shape[key]!.safeParse(value);
      if (!parsed.success) {
        const label = fieldsOf(group, [key])[0]?.label ?? key;
        return { problem: `${label}: ${parsed.error.issues[0]?.message ?? 'not valid'}.` };
      }
      clean[key] = parsed.data;
    }
    const changed = differences(group, clean);
    if (Object.keys(changed).length) settings[group.id] = changed;
  }
  return { settings };
}

/** Saved starting settings, keeping only fields that are still starting settings and still valid. */
export function cleanStarting(saved: unknown): StartingSettings {
  const stored = saved && typeof saved === 'object' ? (saved as Record<string, unknown>) : {};
  const out: StartingSettings = {};
  for (const { group, keys } of startingGroups()) {
    const layer = stored[group.id];
    if (!layer || typeof layer !== 'object') continue;
    const resolved = resolveSettings(group, [layer as Record<string, unknown>]) as Record<string, unknown>;
    const kept = differences(group, Object.fromEntries(keys.filter((k) => k in layer).map((k) => [k, resolved[k]])));
    if (Object.keys(kept).length) out[group.id] = kept;
  }
  return out;
}

export const HATCH_DEFAULTS: NewBusinessDefaults = {
  statuses: DEFAULT_STATUSES.map((s) => ({ ...s, customerVisible: true, ready: false })),
  reasons: [...DEFAULT_REASONS],
  taxRates: [...DEFAULT_TAX_RATES],
  settings: {},
  features: [],
};

/** What's stored (any part may be missing or out of date) → what a new business gets. */
export function resolveNewBusiness(saved: unknown): NewBusinessDefaults {
  const v = saved && typeof saved === 'object' ? (saved as Record<string, unknown>) : {};
  const statuses = statusDefaults.safeParse(v.statuses);
  const reasons = reasonDefaults.safeParse(v.reasons);
  const taxRates = taxRateDefaults.safeParse(v.taxRates);
  return {
    statuses: statuses.success ? statuses.data : HATCH_DEFAULTS.statuses,
    reasons: reasons.success ? reasons.data : HATCH_DEFAULTS.reasons,
    taxRates: taxRates.success ? taxRates.data : HATCH_DEFAULTS.taxRates,
    settings: cleanStarting(v.settings),
    features: cleanStartingFeatures(v.features),
  };
}

/** Which parts the Console has changed from Hatch's own. */
export function changedParts(defaults: NewBusinessDefaults): Record<DefaultsPart, boolean> {
  return {
    statuses: !same(defaults.statuses, HATCH_DEFAULTS.statuses),
    reasons: !same(defaults.reasons, HATCH_DEFAULTS.reasons),
    taxRates: !same(defaults.taxRates, HATCH_DEFAULTS.taxRates),
    settings: Object.keys(defaults.settings).length > 0,
    features: defaults.features.length > 0,
  };
}
