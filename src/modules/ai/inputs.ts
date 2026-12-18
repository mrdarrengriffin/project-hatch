import { z } from 'astro/zod';
import { AI_FEATURES, AI_TASKS, findModel, type AiTask } from './catalogue';

/**
 * The Console's AI forms. Each feature posts `on:<feature>` (a checkbox) and `model:<feature>` ('' = platform
 * default); the AI page posts `default:<task>`. Models must be ones the catalogue has for that task.
 */

const modelFor = (task: AiTask) =>
  z.string().refine((id) => !!findModel(task, id), { error: 'Choose one of the listed models.' });

export const businessAiInput = z.object({
  enabled: z.boolean(),
  features: z.object(
    Object.fromEntries(
      AI_FEATURES.map((f) => [f.id, z.object({ on: z.boolean(), model: modelFor(f.task).nullable() })]),
    ),
  ),
});

export function businessAiFromForm(form: FormData): unknown {
  return {
    enabled: form.get('enabled') === 'on',
    features: Object.fromEntries(
      AI_FEATURES.map((f) => [f.id, { on: form.get(`on:${f.id}`) === 'on', model: String(form.get(`model:${f.id}`) ?? '') || null }]),
    ),
  };
}

export const aiDefaultsInput = z.object(
  Object.fromEntries((Object.keys(AI_TASKS) as AiTask[]).map((t) => [t, modelFor(t)])),
);

export function aiDefaultsFromForm(form: FormData): unknown {
  return Object.fromEntries(Object.keys(AI_TASKS).map((t) => [t, String(form.get(`default:${t}`) ?? '')]));
}
