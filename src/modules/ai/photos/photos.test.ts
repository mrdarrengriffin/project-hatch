import { describe, expect, it } from 'vitest';
import { modelsFor } from '../catalogue';
import { imageSize, MIN_PHOTO_SIDE, parseCheck, planFor } from './check';
import { checkText, dataUri, EDIT_INPUTS, editInput, findImage } from './requests';

const ok = { food: true, cutOff: false, blurry: false };
const big = { width: 1200, height: 900 };

describe('photo check', () => {
  it('reads the answer, with or without a code fence', () => {
    expect(parseCheck('{"blurry":false,"cutOff":true,"food":true}')).toEqual({ food: true, cutOff: true, blurry: false });
    expect(parseCheck('```json\n{ "food": true, "cutOff": false, "blurry": false }\n```')).toEqual(ok);
    expect(parseCheck({ food: true, cutOff: false, blurry: false })).toEqual(ok);
  });

  it('gives null for anything else', () => {
    expect(parseCheck('I think it is a burger')).toBeNull();
    expect(parseCheck('{"food":"yes","cutOff":false,"blurry":false}')).toBeNull();
    expect(parseCheck('{broken')).toBeNull();
    expect(parseCheck(null)).toBeNull();
  });

  it('picks the studio prompt for a whole dish and the close-up prompt when the food runs off the edges', () => {
    expect(planFor(big, ok)).toEqual({ prompt: 'studio' });
    expect(planFor(big, { ...ok, cutOff: true })).toEqual({ prompt: 'closeup' });
  });

  it('turns away small, blurry and non-food photos', () => {
    expect(planFor({ width: 1200, height: MIN_PHOTO_SIDE - 1 }, ok)).toHaveProperty('refused');
    expect(planFor(big, { ...ok, blurry: true })).toHaveProperty('refused');
    expect(planFor(big, { ...ok, food: false })).toHaveProperty('refused');
  });

  it('carries on with the studio prompt when the check or the size is unknown', () => {
    expect(planFor(big, null)).toEqual({ prompt: 'studio' });
    expect(planFor(null, ok)).toEqual({ prompt: 'studio' });
  });
});

describe('image size from the header', () => {
  it('reads a PNG', () => {
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    png.set([0, 0, 0x04, 0xb0, 0, 0, 0x03, 0x84], 16); // 1200 × 900
    expect(imageSize(png, 'png')).toEqual({ width: 1200, height: 900 });
  });

  it('reads a JPEG past its APP segments', () => {
    const jpg = new Uint8Array([
      0xff, 0xd8, // SOI
      0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, // APP0, 2 bytes of data
      0xff, 0xc4, 0x00, 0x03, 0x00, // DHT shares the SOF range but isn't one
      0xff, 0xc2, 0x00, 0x0b, 0x08, 0x03, 0x84, 0x04, 0xb0, 0x03, 0x01, 0x11, 0x00, // progressive SOF: 900 high, 1200 wide
    ]);
    expect(imageSize(jpg, 'jpg')).toEqual({ width: 1200, height: 900 });
  });

  it('reads lossy, lossless and extended WebP', () => {
    const riff = (chunk: string, body: number[]) => {
      const b = new Uint8Array(32);
      b.set([...'RIFF'].map((c) => c.charCodeAt(0)));
      b.set([...'WEBP'].map((c) => c.charCodeAt(0)), 8);
      b.set([...chunk].map((c) => c.charCodeAt(0)), 12);
      b.set(body, 20);
      return b;
    };
    // VP8: frame tag, start code, then 14-bit width and height (little-endian).
    expect(imageSize(riff('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, 0xb0, 0x04, 0x84, 0x03]), 'webp')).toEqual({ width: 1200, height: 900 });
    // VP8L: signature 0x2f, then width-1 and height-1 in 14 bits each (1199, 899).
    const w = 1199, h = 899;
    const bits = w | (h << 14);
    expect(imageSize(riff('VP8L', [0x2f, bits & 0xff, (bits >> 8) & 0xff, (bits >> 16) & 0xff, (bits >> 24) & 0xff]), 'webp')).toEqual({ width: 1200, height: 900 });
    // VP8X: flags, reserved, then width-1 and height-1 in 24 bits each.
    expect(imageSize(riff('VP8X', [0, 0, 0, 0, 0xaf, 0x04, 0x00, 0x83, 0x03, 0x00]), 'webp')).toEqual({ width: 1200, height: 900 });
  });

  it('gives null for a cut-short file', () => {
    expect(imageSize(new Uint8Array([0xff, 0xd8]), 'jpg')).toBeNull();
    expect(imageSize(new Uint8Array(10), 'png')).toBeNull();
  });
});

describe('model requests', () => {
  it('has a request shape for every image model in the catalogue', () => {
    for (const model of modelsFor('image-edit')) expect(EDIT_INPUTS[model.id], model.id).toBeTypeOf('function');
  });

  it('asks for transparency only on a model that has it, and only when asked', () => {
    const [nano3] = modelsFor('image-edit').filter((m) => m.id === 'nano-banana-3');
    expect(editInput(nano3!, 'data:', 'p', true)).toMatchObject({ background: 'transparent', output_format: 'png' });
    expect(editInput(nano3!, 'data:', 'p', false)).not.toHaveProperty('background');
  });

  it('finds the image in any reply shape', () => {
    expect(findImage({ state: 'Completed', result: { image: 'https://example.com/a.jpg' } })).toBe('https://example.com/a.jpg');
    expect(findImage({ images: ['data:image/png;base64,AAAA'] })).toBe('data:image/png;base64,AAAA');
    expect(findImage({ state: 'Completed', note: 'http://not-https.example' })).toBeNull();
  });

  it('reads the check text from either reply shape', () => {
    expect(checkText({ response: '{"food":true}' })).toBe('{"food":true}');
    expect(checkText({ choices: [{ message: { content: 'x' } }] })).toBe('x');
  });

  it('encodes a photo as a data URI', () => {
    expect(dataUri(new Uint8Array([104, 105]), 'image/jpeg')).toBe('data:image/jpeg;base64,aGk=');
  });
});
