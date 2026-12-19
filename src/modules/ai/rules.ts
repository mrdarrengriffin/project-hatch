import { AI_FEATURES, AI_TASKS, findFeature, findModel, STARTING_DEFAULTS, type AiFeature, type AiModel, type AiTask } from './catalogue';
import type { BusinessAiFeatures } from './schema';

/** What the Console saved for a business's AI features; null when nothing was saved. */
export interface BusinessAiState {
  features: BusinessAiFeatures;
}

export type AiDefaults = Partial<Record<AiTask, string>>;

/** The platform default for a task: the Console's choice if it's still a known model, else the starting default. */
export function defaultModel(task: AiTask, defaults: AiDefaults): AiModel {
  return findModel(task, defaults[task]) ?? findModel(task, STARTING_DEFAULTS[task])!;
}

/** Every task's default, filled in. */
export function allDefaults(defaults: AiDefaults): Record<AiTask, AiModel> {
  return Object.fromEntries((Object.keys(AI_TASKS) as AiTask[]).map((t) => [t, defaultModel(t, defaults)])) as Record<AiTask, AiModel>;
}

export interface FeatureSetting {
  feature: AiFeature;
  on: boolean;
  /** The override, or null when the feature follows the platform default. */
  override: AiModel | null;
  /** The model it actually uses. */
  model: AiModel;
}

/** How each feature is set for a business, as the Console shows it (whether or not AI is on). */
export function featureSettings(state: BusinessAiState | null, defaults: AiDefaults): FeatureSetting[] {
  return AI_FEATURES.map((feature) => {
    const saved = state?.features[feature.id];
    // An override for a model that's since been removed falls back to the default.
    const override = findModel(feature.task, saved?.model) ?? null;
    return { feature, on: saved?.on ?? true, override, model: override ?? defaultModel(feature.task, defaults) };
  });
}

/** The model a feature should use for this business, or null when it hasn't got AI (`given`) or that feature is off. */
export function resolveFeature(given: boolean, state: BusinessAiState | null, defaults: AiDefaults, featureId: string): AiModel | null {
  if (!given || !findFeature(featureId)) return null;
  const setting = featureSettings(state, defaults).find((s) => s.feature.id === featureId)!;
  return setting.on ? setting.model : null;
}
