import { describe, expect, it } from 'vitest';
import { AI_MODELS, STARTING_DEFAULTS } from './catalogue';
import { aiDefaultsFromForm, aiDefaultsInput, businessAiFromForm, businessAiInput } from './inputs';
import { defaultModel, featureSettings, resolveFeature } from './rules';

const on = (features = {}) => ({ features });

describe('AI settings per business', () => {
  it('starts every task on a model it has', () => {
    for (const id of Object.values(STARTING_DEFAULTS)) expect(AI_MODELS.some((m) => m.id === id)).toBe(true);
  });

  it('gives nothing when the business has no AI, or it is off', () => {
    expect(resolveFeature(false, null, {}, 'menu-photos')).toBeNull();
    expect(resolveFeature(false, on(), {}, 'menu-photos')).toBeNull();
    expect(resolveFeature(true, on(), {}, 'no-such-feature')).toBeNull();
  });

  it('turns features on with AI, on the platform default', () => {
    expect(resolveFeature(true, on(), {}, 'menu-photos')?.id).toBe('nano-banana-3');
    expect(resolveFeature(true, on(), { 'image-edit': 'flux-2-max' }, 'menu-photos')?.id).toBe('flux-2-max');
  });

  it('lets a business switch a feature off or use its own model', () => {
    expect(resolveFeature(true, on({ 'menu-photos': { on: false, model: null } }), {}, 'menu-photos')).toBeNull();
    const own = on({ 'menu-photos': { on: true, model: 'flux-3.1' } });
    expect(resolveFeature(true, own, { 'image-edit': 'nano-banana-2' }, 'menu-photos')?.id).toBe('flux-3.1');
  });

  it('falls back to the default when a saved model no longer exists', () => {
    expect(defaultModel('image-edit', { 'image-edit': 'retired-model' }).id).toBe('nano-banana-3');
    const [setting] = featureSettings(on({ 'menu-photos': { on: true, model: 'retired-model' } }), {});
    expect(setting).toMatchObject({ override: null, model: { id: 'nano-banana-3' } });
  });
});

describe('Console AI forms', () => {
  const form = (entries: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(entries)) f.set(k, v);
    return f;
  };

  it('reads the business form: unticked boxes are off, an empty model is the default', () => {
    expect(businessAiInput.parse(businessAiFromForm(form({ 'model:menu-photos': '' })))).toEqual({
      features: { 'menu-photos': { on: false, model: null }, 'menu-translations': { on: false, model: null } },
    });
    expect(businessAiInput.parse(businessAiFromForm(form({ 'on:menu-photos': 'on', 'model:menu-photos': 'flux-3.1' })))).toEqual({
      features: { 'menu-photos': { on: true, model: 'flux-3.1' }, 'menu-translations': { on: false, model: null } },
    });
  });

  it('refuses models the catalogue does not have', () => {
    expect(businessAiInput.safeParse(businessAiFromForm(form({ 'model:menu-photos': 'gpt-anything' }))).success).toBe(false);
    expect(aiDefaultsInput.safeParse(aiDefaultsFromForm(form({ 'default:image-edit': 'gpt-anything' }))).success).toBe(false);
    expect(aiDefaultsInput.parse(aiDefaultsFromForm(form({ 'default:image-edit': 'nano-banana-2', 'default:translate': 'llama-3.3-70b' })))).toEqual({
      'image-edit': 'nano-banana-2',
      translate: 'llama-3.3-70b',
    });
  });
});
