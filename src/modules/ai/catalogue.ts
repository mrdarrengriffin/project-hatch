/**
 * The AI tasks, models and features Hatch knows about (issue #11, #12). One place in code: the Console picks from
 * these, and a feature asks `aiFeature()` which model to use. Models run through Cloudflare's AI Gateway.
 */

export const AI_TASKS = {
  'image-edit': { name: 'Photo editing', description: 'Turns a staff photo into a studio-style menu photo.' },
  translate: { name: 'Translation', description: 'Suggests menu translations for the owner to check.' },
} as const;
export type AiTask = keyof typeof AI_TASKS;

export interface AiModel {
  id: string;
  task: AiTask;
  name: string;
  maker: string;
  /** The model's id on Cloudflare's AI Gateway. */
  gateway: string;
  /** Returns a real transparent background (image models). */
  transparent: boolean;
  /** One line from the tests in `docs/ai-photos.md`. */
  note: string;
}

export const AI_MODELS: readonly AiModel[] = [
  {
    id: 'flux-2-max',
    task: 'image-edit',
    name: 'FLUX.2 max',
    maker: 'Black Forest Labs',
    gateway: 'black-forest-labs/flux-2-max',
    transparent: false,
    note: 'Most natural detail; the slowest and dearest of the four.',
  },
  {
    id: 'flux-3.1',
    task: 'image-edit',
    name: 'FLUX 3.1',
    maker: 'Black Forest Labs',
    gateway: 'black-forest-labs/flux-3.1-image',
    transparent: false,
    note: 'Faithful, quick and cheap.',
  },
  {
    id: 'nano-banana-2',
    task: 'image-edit',
    name: 'Nano Banana 2',
    maker: 'Google',
    gateway: 'google/nano-banana-2',
    transparent: false,
    note: 'Faithful; mid to high cost.',
  },
  {
    id: 'nano-banana-3',
    task: 'image-edit',
    name: 'Nano Banana 3',
    maker: 'Google',
    gateway: 'google/nano-banana-3',
    transparent: true,
    note: 'Faithful; the only one with transparent backgrounds.',
  },
  // Text models for translation (#32, D65), all through the same gateway token.
  {
    id: 'claude-haiku-5.5',
    task: 'translate',
    name: 'Claude Haiku 5.5',
    maker: 'Anthropic',
    gateway: 'anthropic/claude-haiku-5.5',
    transparent: false,
    note: 'Natural wording in all three languages; about a tenth of a penny per language.',
  },
  {
    id: 'claude-sonnet-5.5',
    task: 'translate',
    name: 'Claude Sonnet 5.5',
    maker: 'Anthropic',
    gateway: 'anthropic/claude-sonnet-5.5',
    transparent: false,
    note: 'The most careful; a few pence per language.',
  },
  {
    id: 'llama-3.3-70b',
    task: 'translate',
    name: 'Llama 3.3 70B',
    maker: 'Meta (on Cloudflare)',
    gateway: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
    transparent: false,
    note: 'Cheapest, but made real mistakes in our tests (“hot honey” as bitter honey in Polish); not recommended.',
  },
];

export interface AiFeature {
  id: string;
  name: string;
  description: string;
  /** The task whose model this feature uses. */
  task: AiTask;
}

export const AI_FEATURES: readonly AiFeature[] = [
  {
    id: 'menu-photos',
    name: 'Menu photos',
    description: 'Staff turn their own photos into studio-style menu photos, and approve each one.',
    task: 'image-edit',
  },
  {
    id: 'menu-translations',
    name: 'Menu translations',
    description: 'Suggests the blank translations on the Translations page; the owner checks them and saves.',
    task: 'translate',
  },
];

/** Used until the Console sets a default for a task. */
export const STARTING_DEFAULTS: Record<AiTask, string> = { 'image-edit': 'flux-2-max', translate: 'claude-haiku-5.5' };

export const modelsFor = (task: AiTask) => AI_MODELS.filter((m) => m.task === task);
export const findModel = (task: AiTask, id: string | null | undefined) => AI_MODELS.find((m) => m.task === task && m.id === id);
export const findFeature = (id: string) => AI_FEATURES.find((f) => f.id === id);
