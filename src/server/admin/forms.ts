import { isInputError, type ActionError } from 'astro:actions';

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

/** Flash notes after a redirect, chosen by key so the query string can't inject text. */
export const NOTES = {
  saved: 'Saved.',
  deleted: 'Deleted.',
  created: 'Created.',
} as const;
export type NoteKey = keyof typeof NOTES;

export function noteFrom(url: URL): string | null {
  const key = url.searchParams.get('note');
  return key && key in NOTES ? NOTES[key as NoteKey] : null;
}

export function withNote(path: string, note: NoteKey): string {
  return `${path}?note=${note}`;
}
