/**
 * The AI tasks, models and features Hatch knows about (issue #11, #12). One place in code: the Console picks from
 * these, and a feature asks `aiFeature()` which model to use. Models run through Cloudflare's AI Gateway.
 */

export const AI_TASKS = {
  'image-edit': { name: 'Photo editing', description: 'Turns a staff photo into a menu photo in the look the business chose.' },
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
    note: 'Best on plain white. On tables and other scenes it added or lost food and came out yellow, so not recommended for those. The slowest, about $0.10 a photo.',
  },
  {
    id: 'flux-3.1',
    task: 'image-edit',
    name: 'FLUX 3.1',
    maker: 'Black Forest Labs',
    gateway: 'black-forest-labs/flux-3.1-image',
    transparent: false,
    note: 'The most careful with the food, quick, about $0.02 a photo. Ignores From above, and sometimes crops wide dishes or adds window shadows.',
  },
  {
    id: 'nano-banana-2',
    task: 'image-edit',
    name: 'Nano Banana 2',
    maker: 'Google',
    gateway: 'google/nano-banana-2',
    transparent: false,
    note: 'Faithful on plain white, and good the one time we tried it on a white table. Other scenes not tried.',
  },
  {
    id: 'nano-banana-3',
    task: 'image-edit',
    name: 'Nano Banana 3',
    maker: 'Google',
    gateway: 'google/nano-banana-3',
    transparent: true,
    note: 'Recommended: follows the look and framing best, about $0.05 a photo. The only one that can do No background.',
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
    description: 'Staff turn their own photos into menu photos in the look they choose, and approve each one.',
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
export const STARTING_DEFAULTS: Record<AiTask, string> = { 'image-edit': 'nano-banana-3', translate: 'claude-haiku-5.5' };

export const modelsFor = (task: AiTask) => AI_MODELS.filter((m) => m.task === task);
export const findModel = (task: AiTask, id: string | null | undefined) => AI_MODELS.find((m) => m.task === task && m.id === id);
export const findFeature = (id: string) => AI_FEATURES.find((f) => f.id === id);
