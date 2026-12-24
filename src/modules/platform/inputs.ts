import { z } from 'astro/zod';
import type { ReasonKind } from '~/db/schema';
import { percentToBp } from '~/modules/catalogue/vat';
import { statusInput, statusProblem } from '~/modules/orders/inputs';
import type { FormProblem } from '~/server/admin/forms';
import { fromLondonInput } from '~/server/time';

/** The Console's Settings forms (issue #12): the notice, and what a new business starts with. */

export const noticeInput = z
  .object({
    on: z.boolean(),
    message: z.string().trim().max(200, 'Keep it to 200 characters.'),
    from: z.number({ error: 'Enter a date and time, or leave it empty.' }).nullable(),
    until: z.number({ error: 'Enter a date and time, or leave it empty.' }).nullable(),
  })
  .superRefine((n, ctx) => {
    if (n.on && !n.message) ctx.addIssue({ code: 'custom', path: ['message'], message: 'Write the message businesses will see.' });
    if (n.from !== null && n.until !== null && n.until <= n.from) ctx.addIssue({ code: 'custom', path: ['until'], message: 'End it after it starts.' });
  });

/** The notice form: times typed in London time, empty for none. */
export function noticeFromForm(form: FormData): unknown {
  const time = (key: string) => {
    const raw = String(form.get(key) ?? '').trim();
    return raw ? (fromLondonInput(raw) ?? Number.NaN) : null;
  };
  return { on: form.get('on') === 'on', message: String(form.get('message') ?? ''), from: time('from'), until: time('until') };
}

export const statusDefaults = z
  .array(statusInput.omit({ id: true }))
  .min(1, 'Keep at least one status.')
  .max(20, 'Twenty statuses at most.')
  .superRefine((rows, ctx) => {
    const problem = statusProblem(rows);
    if (problem) ctx.addIssue({ code: 'custom', message: problem });
  });
export type StatusDefault = z.output<typeof statusDefaults>[number];

/** Staff always need a reason to choose for these (as `src/modules/orders/reasons.ts` keeps for a business). */
const NEEDED: { kind: ReasonKind; label: string }[] = [
  { kind: 'void', label: 'cancel' },
  { kind: 'refund', label: 'refund' },
  { kind: 'comp', label: 'free' },
];

export const reasonDefaults = z
  .array(z.object({ kind: z.enum(['void', 'refund', 'comp', 'waste']), label: z.string().trim().min(1, 'Enter the reason.').max(40) }))
  .max(60)
  .superRefine((rows, ctx) => {
    const missing = NEEDED.find((n) => !rows.some((r) => r.kind === n.kind));
    if (missing) ctx.addIssue({ code: 'custom', message: `Keep at least one ${missing.label} reason: staff choose one each time.` });
  });
export type ReasonDefault = z.output<typeof reasonDefaults>[number];

export const taxRateDefaults = z
  .array(
    z.object({
      name: z.string().trim().min(1, 'Enter a name.').max(40),
      rateBp: z.number({ error: 'Enter a rate from 0 to 100%, e.g. 20 or 5.5.' }).int().min(0).max(10_000),
    }),
  )
  .min(1, 'Keep at least one VAT rate.')
  .max(20);
export type TaxRateDefault = z.output<typeof taxRateDefaults>[number];

/**
 * Rows of a list form, posted as `<prefix>-<n>-<field>` (the row list renumbers them after each add, move or
 * remove), in the order of n. A checkbox that isn't ticked isn't posted.
 */
export function formRows(form: FormData, prefix: string): Record<string, string>[] {
  const pattern = new RegExp(`^${prefix}-(\\d+)-(\\w+)$`);
  const rows = new Map<number, Record<string, string>>();
  for (const [key, value] of form.entries()) {
    const m = pattern.exec(key);
    if (!m || typeof value !== 'string') continue;
    const n = Number(m[1]);
    rows.set(n, { ...rows.get(n), [m[2]!]: value });
  }
  return [...rows.entries()].sort(([a], [b]) => a - b).map(([, row]) => row);
}

export function statusesFromForm(form: FormData): unknown {
  return formRows(form, 'status').map((r) => ({
    name: r.name ?? '',
    colour: r.colour ?? '',
    alerting: r.alerting === 'on',
    closed: r.closed === 'on',
    customerVisible: r.customerVisible === 'on',
    ready: r.ready === 'on',
  }));
}

export const REASON_LISTS: ReasonKind[] = ['void', 'refund', 'comp', 'waste'];

/** One list per kind of reason, each posted as `reason-<kind>-<n>-label`. */
export function reasonsFromForm(form: FormData): unknown {
  return REASON_LISTS.flatMap((kind) => formRows(form, `reason-${kind}`).map((r) => ({ kind, label: r.label ?? '' })));
}

export function taxRatesFromForm(form: FormData): unknown {
  return formRows(form, 'vat').map((r) => ({ name: r.name ?? '', rateBp: percentToBp(r.rate ?? '') ?? Number.NaN }));
}

/** A list form's first problem, saying which row ("Status 2: Enter a name.") when it's about one. */
export function listProblem(error: z.ZodError, noun?: string): FormProblem {
  const issue = error.issues[0]!;
  const row = issue.path.find((p) => typeof p === 'number');
  return { message: noun && row !== undefined ? `${noun} ${row + 1}: ${issue.message}` : issue.message, fields: {} };
}
