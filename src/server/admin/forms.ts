import type { AstroGlobal } from 'astro';
import { isInputError, type ActionError } from 'astro:actions';
import { z } from 'astro/zod';

/** What a page shows after a form action failed: a message, plus per-field messages for bad input. */
export interface FormProblem {
  message: string;
  fields: Record<string, string | undefined>;
}

export function formProblem(error: ActionError | undefined): FormProblem | null {
  if (!error) return null;
  if (isInputError(error)) {
    const fields = Object.fromEntries(Object.entries(error.fields).map(([k, v]) => [k, v?.[0]]));
    return { message: 'Please check the highlighted fields.', fields };
  }
  return { message: error.message, fields: {} };
}

/** The same, for pages that check a posted form with Zod themselves (the Console, which has no actions). */
export function zodProblem(error: z.ZodError): FormProblem {
  const fieldErrors: Record<string, string[] | undefined> = z.flattenError(error).fieldErrors;
  const fields = Object.fromEntries(Object.entries(fieldErrors).map(([k, v]) => [k, v?.[0]]));
  return { message: 'Please check the highlighted fields.', fields };
}

/** Flash notes after a redirect, chosen by key so the query string can't inject text. */
export const NOTES = {
  saved: 'Saved.',
  deleted: 'Deleted.',
  created: 'Created.',
  archived: 'Archived.',
  done: 'Done.',
} as const;
export type NoteKey = keyof typeof NOTES;

export function noteFrom(url: URL): string | null {
  const key = url.searchParams.get('note');
  return key && key in NOTES ? NOTES[key as NoteKey] : null;
}

export function withNote(path: string, note: NoteKey): string {
  const url = new URL(path, 'http://x');
  url.searchParams.set('note', note);
  return url.pathname + url.search;
}

type ActionRef = Parameters<AstroGlobal['getActionResult']>[0];

/**
 * The admin's post-redirect-get: if any of `entries` just ran and succeeded, return where to redirect (with
 * its note, or the URL's `then` for actions that create something); if it failed, the problem to show.
 */
export function afterActions(
  astro: AstroGlobal,
  entries: [ActionRef, NoteKey | null, ((data: unknown) => string)?][],
): { redirect: string | null; problem: FormProblem | null } {
  const back = astro.url.pathname + astro.url.search;
  for (const [action, note, to] of entries) {
    const result = astro.getActionResult(action);
    if (!result) continue;
    if (result.error) return { redirect: null, problem: formProblem(result.error) };
    const target = to ? to(result.data) : back;
    return { redirect: note ? withNote(target, note) : target, problem: null };
  }
  return { redirect: null, problem: null };
}
