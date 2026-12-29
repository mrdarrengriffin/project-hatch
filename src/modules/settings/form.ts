import type { z } from 'astro/zod';
import type { SettingsGroup } from './resolve';
import { FIELD_TEXT } from './sections';

/** How a settings field is edited, read from its Zod schema (defaults, nullables and checks unwrapped). */
export type FieldKind =
  | { kind: 'boolean' }
  | { kind: 'number' }
  /** A number field whose name ends in `Pence`: typed and shown in pounds, stored in pence. */
  | { kind: 'money' }
  | { kind: 'string'; nullable: boolean }
  | { kind: 'enum'; options: string[] };

export interface Field {
  key: string;
  label: string;
  /** One line saying what the setting does (docs/structure.md). */
  help?: string;
  input: FieldKind;
}

interface Def {
  type: string;
  innerType?: z.ZodType;
  entries?: Record<string, string>;
}
const defOf = (s: z.ZodType) => (s as unknown as { _zod: { def: Def } })._zod.def;

function kindOf(schema: z.ZodType, nullable = false): FieldKind {
  const def = defOf(schema);
  switch (def.type) {
    case 'default':
    case 'optional':
      return kindOf(def.innerType!, nullable);
    case 'nullable':
      return kindOf(def.innerType!, true);
    case 'boolean':
      return { kind: 'boolean' };
    case 'number':
      return { kind: 'number' };
    case 'enum':
      return { kind: 'enum', options: Object.values(def.entries ?? {}) };
    default:
      return { kind: 'string', nullable };
  }
}

/** "returnAfterOrderSeconds" → "Return after order seconds". */
export function humanize(key: string): string {
  const words = key.replace(/([A-Z])/g, ' $1').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const shapeOf = (group: SettingsGroup) => group.schema.shape as Record<string, z.ZodType>;

/** A group's fields (or just `keys`, in that order), with their plain labels and help. */
export function fieldsOf(group: SettingsGroup, keys?: readonly string[]): Field[] {
  const shape = shapeOf(group);
  return (keys ?? Object.keys(shape))
    .filter((key) => key in shape)
    .map((key) => {
      const text = FIELD_TEXT[`${group.id}.${key}`];
      const kind = kindOf(shape[key]!);
      return { key, label: text?.label ?? humanize(key), help: text?.help, input: kind.kind === 'number' && key.endsWith('Pence') ? { kind: 'money' as const } : kind };
    });
}

/**
 * Read a settings form. At the account scope every field is posted (unchecked boxes mean off). At a narrower
 * scope a field left blank (or "inherit") isn't overridden. Returns raw values for `cleanOverrides` to validate.
 */
export function readSettingsForm(group: SettingsGroup, form: FormData, base: boolean, keys?: readonly string[], prefix = ''): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fieldsOf(group, keys)) {
    const raw = form.get(prefix + f.key);
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (f.input.kind === 'boolean') {
      if (base) out[f.key] = raw === 'on' || raw === 'yes';
      else if (text === 'yes' || text === 'no') out[f.key] = text === 'yes';
      continue;
    }
    if (!base && (text === '' || text === 'inherit')) continue;
    // A blank number, choice or formatted text (e.g. a time) can't be stored; leaving it out keeps the default.
    if (text === '' && (f.input.kind === 'number' || f.input.kind === 'money' || f.input.kind === 'enum')) continue;
    if (text === '' && f.input.kind === 'string' && !f.input.nullable && !shapeOf(group)[f.key]!.safeParse('').success) continue;
    if (f.input.kind === 'number') out[f.key] = Number(text);
    else if (f.input.kind === 'money') out[f.key] = Math.round(Number(text.replace(/[£,\s]/g, '')) * 100);
    else if (f.input.kind === 'string' && f.input.nullable && text === '') out[f.key] = null;
    else out[f.key] = text;
  }
  return out;
}

/** What a choice is called: this field's own name for it, or the shared one. */
export const optionLabel = (field: string, value: string) => FIELD_OPTIONS[field]?.[value] ?? OPTION_LABELS[value] ?? value;

const minutes = (...n: number[]) => Object.fromEntries(n.map((m) => [String(m), m === 60 ? '1 hour' : `${m} minutes`]));

/** Names for one field's choices, where the shared names below don't fit. Keyed `group.key`. */
const FIELD_OPTIONS: Record<string, Record<string, string>> = {
  'slots.lengthMinutes': minutes(5, 10, 15, 20, 30, 60),
  'slots.notice': { slot: 'One slot', ...minutes(10, 15, 20, 30, 45, 60) },
  'slots.showAs': { window: 'A window: 18:15 – 18:30', time: 'One time: 18:15' },
  'slots.daysAhead': { '0': 'Today only', '1': 'Today and tomorrow', '7': 'A week', '14': 'Two weeks' },
  'slots.cancelUntil': { start: 'You start cooking it', '30': '30 minutes before', '60': '1 hour before', '120': '2 hours before', never: 'They can’t, only you can' },
  'slots.fill': { share: 'Share slots', reserve: 'Reserve slots', one: 'One slot only', orders: 'Count orders' },
  'slots.maxSlots': { '2': '2 slots', '3': '3 slots', '4': '4 slots' },
};

/** Friendly names for choice values in settings forms (others show as they are). */
export const OPTION_LABELS: Record<string, string> = {
  live: 'Live: real card payments',
  test: 'Test mode: nobody is charged',
  channel: 'Order type (all, kiosk, click & collect)',
  status: 'Order status (new, preparing, ready)',
  quiet: 'Quiet',
  normal: 'Normal',
  busy: 'Busy',
  brand: 'Your business logo',
  none: 'No logo',
  day: 'Day: light',
  night: 'Night: dark',
  auto: 'Automatic: night between the night times',
  always: 'Always',
  steady: 'When steady or busy',
  busyOnly: 'Only when busy',
  never: 'Never',
  staff: 'The times below',
  learned: 'Worked out from recent orders',
};
