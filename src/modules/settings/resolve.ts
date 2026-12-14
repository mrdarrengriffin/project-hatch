import type { z } from 'astro/zod';
import type { SettingsScope } from '~/db/schema';

/** Most general first: a later scope overrides an earlier one. */
export const SCOPES: readonly SettingsScope[] = ['account', 'brand', 'location', 'device'];

type Shape = Record<string, z.ZodType>;

/**
 * A settings group: one Zod object whose fields all have defaults, and the scopes allowed to override it
 * (e.g. KDS sounds are per device; the busy status is per brand or location).
 */
export interface SettingsGroup<S extends Shape = Shape> {
  id: string;
  label: string;
  schema: z.ZodObject<S>;
  scopes: readonly SettingsScope[];
}

export function defineGroup<S extends Shape>(group: SettingsGroup<S>): SettingsGroup<S> {
  return group;
}

export type SettingsOf<G extends SettingsGroup> = z.infer<G['schema']>;

/**
 * Merge stored layers (most general first) over the defaults. A stored field that no longer fits the schema
 * (renamed, retyped) is ignored rather than breaking the page, so the default or a lower layer shows through.
 */
export function resolveSettings<G extends SettingsGroup>(
  group: G,
  layers: readonly (Record<string, unknown> | undefined)[],
): SettingsOf<G> {
  const shape = group.schema.shape as Shape;
  const merged: Record<string, unknown> = {};
  for (const layer of layers) {
    for (const [key, value] of Object.entries(layer ?? {})) {
      if (value !== undefined && shape[key]?.safeParse(value).success) merged[key] = value;
    }
  }
  return group.schema.parse(merged) as SettingsOf<G>;
}

/** Validate an override for storage: only known fields, each valid; unset fields are dropped. */
export function cleanOverrides(group: SettingsGroup, values: Record<string, unknown>): Record<string, unknown> {
  // Field by field: `schema.partial()` would still fill every default in, storing the whole group.
  const shape = group.schema.shape as Shape;
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(values)) {
    if (!shape[key]) throw new Error(`Unknown ${group.id} setting: ${key}`);
    if (value !== undefined) clean[key] = shape[key].parse(value);
  }
  return clean;
}
