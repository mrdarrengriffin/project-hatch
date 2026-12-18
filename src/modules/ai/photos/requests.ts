import type { AiModel } from '../catalogue';
import { CHECK_PROMPT } from './prompts';

/**
 * Each image model's request body, as used in the tests (`docs/ai-photos.md`): one 1024 × 1024 image. Every model in
 * the catalogue needs an entry here (a test checks).
 */
type EditInput = (image: string, prompt: string, transparent: boolean) => Record<string, unknown>;

export const EDIT_INPUTS: Record<string, EditInput> = {
  'flux-2-max': (image, prompt) => ({ prompt, input_images: [image], width: 1024, height: 1024, output_format: 'jpeg' }),
  'flux-3.1': (image, prompt) => ({ prompt, images: [image], aspect_ratio: '1:1', resolution: '1MP', mode: 'quality', output_format: 'jpeg' }),
  'nano-banana-2': (image, prompt) => ({ prompt, image_input: [image], aspect_ratio: '1:1', resolution: '1K', output_format: 'jpg' }),
  'nano-banana-3': (image, prompt, transparent) => ({
    prompt,
    image_input: [image],
    aspect_ratio: '1:1',
    resolution: '1K',
    ...(transparent ? { background: 'transparent', output_format: 'png' } : { output_format: 'jpg' }),
  }),
};

export function editInput(model: AiModel, image: string, prompt: string, transparent: boolean): Record<string, unknown> {
  const input = EDIT_INPUTS[model.id];
  if (!input) throw new Error(`No request shape for model ${model.id}`);
  return input(image, prompt, transparent);
}

/** The vision check's request: Cloudflare's chat format, with the photo inline. */
export const checkInput = (image: string) => ({
  messages: [{ role: 'user', content: [{ type: 'text', text: CHECK_PROMPT }, { type: 'image_url', image_url: { url: image } }] }],
  max_tokens: 100,
  temperature: 0,
});

/** The vision check's text from its reply (Cloudflare's models answer in `response`, or OpenAI-style `choices`). */
export function checkText(result: unknown): unknown {
  const r = result as { response?: unknown; choices?: { message?: { content?: unknown } }[] } | null;
  return r?.response ?? r?.choices?.[0]?.message?.content ?? null;
}

/**
 * The image in a model's reply: replies differ by provider (`result.image`, an array, nested), so take the first
 * link or base64 image anywhere in it.
 */
export function findImage(v: unknown): string | null {
  if (typeof v === 'string') return /^https:\/\//.test(v) || /^data:image\//.test(v) || v.length > 5000 ? v : null;
  if (v && typeof v === 'object') {
    for (const x of Object.values(v)) {
      const found = findImage(x);
      if (found) return found;
    }
  }
  return null;
}

/** `data:` URI for a stored photo, the form every model accepts. */
export function dataUri(bytes: Uint8Array, contentType: string): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${contentType};base64,${btoa(bin)}`;
}
