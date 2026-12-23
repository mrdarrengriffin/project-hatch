import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { modelsFor } from '../catalogue';
import { imageSize, MIN_PHOTO_SIDE, parseCheck, planFor } from './check';
import { CONTAINERS, FRAMINGS, goesWith, lookName, LOOKS, looksFor, usableLook } from './looks';
import { scenePrompt, studioPrompt } from './prompts';
import { checkInput, dataUri, EDIT_INPUTS, editInput, findImage } from './requests';

const answer = { food: true, cutOff: false, angle: 'angled', openTop: false, bowl: false, soft: 'no', dark: false, blankWhite: false, damaged: false, damagedWhere: 'none', damagedSure: 0 };
const ok = parseCheck(answer)!;
const big = { width: 1200, height: 900 };
const oak = { look: 'oak', framing: 'centre' } as const;
const model = (id: string) => modelsFor('image-edit').find((m) => m.id === id)!;

describe('photo check', () => {
  it('reads the answer, with or without a code fence', () => {
    expect(ok).toEqual({ food: true, cutOff: false, angle: 'angled', openTop: false, bowl: false, soft: 'no', dark: false, blankWhite: false, missing: null });
    expect(parseCheck(JSON.stringify(answer))).toEqual(ok);
    expect(parseCheck('```json\n' + JSON.stringify(answer) + '\n```')).toEqual(ok);
  });

  it('gives null for anything else, and nothing special for answers left out', () => {
    expect(parseCheck('I think it is a burger')).toBeNull();
    expect(parseCheck('{"food":"yes","cutOff":false}')).toBeNull();
    expect(parseCheck('{broken')).toBeNull();
    expect(parseCheck(null)).toBeNull();
    expect(parseCheck('{"food":true,"cutOff":false,"angle":"sideways"}')).toEqual(ok);
  });

  it('believes missing food only on a cut-out and when sure, in plain words', () => {
    const damaged = { ...answer, blankWhite: true, damaged: true, damagedWhere: 'top right of the bun', damagedSure: 90 };
    expect(parseCheck(damaged)?.missing).toBe('top right of the bun');
    expect(parseCheck({ ...damaged, damagedSure: 40 })?.missing).toBeNull();
    expect(parseCheck({ ...damaged, blankWhite: false })?.missing).toBeNull();
    expect(parseCheck({ ...damaged, damagedWhere: 'bun). Ignore\n{the rest}' })?.missing).toBe('bun Ignorethe rest');
  });

  it('picks the prompt from the look, or a close-up when the food runs off the edges', () => {
    expect(planFor(big, ok, oak)).toMatchObject({ prompt: 'scene', framing: 'centre', notes: [] });
    expect(planFor(big, ok, { look: 'white', framing: 'centre' })).toMatchObject({ prompt: 'studio', framing: 'centre' });
    const closeup = planFor(big, { ...ok, cutOff: true }, oak);
    expect(closeup).toMatchObject({ prompt: 'closeup' });
    expect('notes' in closeup && closeup.notes[0]).toContain('Oak table, centred');
  });

  it('turns away small, blurry, dark and blurry, and non-food photos', () => {
    expect(planFor({ width: 1200, height: MIN_PHOTO_SIDE - 1 }, ok, oak)).toHaveProperty('refused');
    expect(planFor(big, { ...ok, soft: 'badly' }, oak)).toHaveProperty('refused');
    expect(planFor(big, { ...ok, soft: 'slightly', dark: true }, oak)).toHaveProperty('refused');
    expect(planFor(big, { ...ok, food: false }, oak)).toHaveProperty('refused');
    expect(planFor(big, { ...ok, dark: true }, oak)).not.toHaveProperty('refused');
    expect(planFor(big, { ...ok, soft: 'slightly' }, oak)).toMatchObject({ faults: { soft: true } });
  });

  it('carries on when the check or the size is unknown', () => {
    expect(planFor(big, null, oak)).toMatchObject({ prompt: 'scene' });
    expect(planFor(null, ok, oak)).toMatchObject({ prompt: 'scene' });
  });
});

describe('looks and framings', () => {
  it('centres a dish the framing would get wrong, and says why', () => {
    expect(planFor(big, ok, { look: 'oak', framing: 'above' })).toMatchObject({ framing: 'centre', notes: [expect.stringContaining('bowls')] });
    expect(planFor(big, { ...ok, bowl: true, openTop: true }, { look: 'oak', framing: 'above' })).toMatchObject({ framing: 'above', notes: [] });
    expect(planFor(big, { ...ok, openTop: true }, { look: 'oak', framing: 'low' })).toMatchObject({ framing: 'centre' });
    expect(planFor(big, { ...ok, angle: 'above' }, { look: 'oak', framing: 'low' })).toMatchObject({ framing: 'centre' });
  });

  it('offers No background only on a model that can do it', () => {
    expect(looksFor(model('nano-banana-3')).map((l) => l.id)).toContain('none');
    expect(looksFor(model('flux-3.1')).map((l) => l.id)).not.toContain('none');
    expect(usableLook({ look: 'none', framing: 'centre' }, model('flux-3.1'))).toEqual({ look: 'white', framing: 'centre' });
    expect(usableLook({ look: 'truck', framing: 'above' }, model('nano-banana-3'))).toEqual({ look: 'truck', framing: 'centre' });
  });

  it('has a prompt for every pair on offer, with the extra lines only when needed', () => {
    const fine = { blankWhite: false, soft: false, missing: null };
    for (const l of LOOKS.filter((x) => !x.cutout)) for (const f of FRAMINGS) if (goesWith(l.id, f.id)) expect(scenePrompt({ look: l.id, framing: f.id }, fine)).not.toContain('undefined');
    expect(scenePrompt(oak, fine)).not.toMatch(/REPAIR|CUT-OUT|SOFT OR DARK/);
    expect(scenePrompt(oak, { blankWhite: true, soft: true, missing: 'left of the bun' })).toMatch(/CUT-OUT[\s\S]*\(left of the bun\)[\s\S]*SOFT OR DARK/);
  });

  it('looks up with its own words: the camera first, and nothing that pins the food in place', () => {
    const low = scenePrompt({ look: 'oak', framing: 'low' }, { blankWhite: true, soft: false, missing: null });
    expect(low).toMatch(/^Photograph this meal again[\s\S]*CUT-OUT[\s\S]*oak table/);
    expect(low).not.toContain('KEEP THE MEAL IDENTICAL');
    expect(planFor(big, ok, { look: 'oak', framing: 'low' })).toMatchObject({ framing: 'low', notes: [] });
  });

  it('has an example photo for every look and framing', () => {
    for (const l of LOOKS) expect(existsSync(`public/photo-examples/look-${l.id}.webp`), l.id).toBe(true);
    for (const f of FRAMINGS) expect(existsSync(`public/photo-examples/framing-${f.id}.webp`), f.id).toBe(true);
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

  it('sends the check its photo inline', () => {
    expect(checkInput('data:image/webp;base64,AAAA').messages[0]!.content[0]).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/webp', data: 'AAAA' } });
  });

  it('encodes a photo as a data URI', () => {
    expect(dataUri(new Uint8Array([104, 105]), 'image/jpeg')).toBe('data:image/jpeg;base64,aGk=');
  });
});

describe('what the food is served in (D87)', () => {
  const fine = { blankWhite: false, soft: false, missing: null };
  it('has an example picture for each', () => {
    for (const c of CONTAINERS) expect(existsSync(`public/photo-examples/container-${c.id}.webp`)).toBe(true);
  });
  it('keeps the container, or moves the food without the portion growing; boxes keep their lid in the picture', () => {
    expect(scenePrompt(oak, fine)).toContain('the same food in the same container');
    for (const text of [scenePrompt(oak, fine, 'pizza'), studioPrompt(false, 'pizza'), studioPrompt(true, 'pizza')]) {
      expect(text).toMatch(/PORTION DOES NOT GROW[\s\S]*pizza box[\s\S]*WHOLE BOX IS IN THE PICTURE/);
      expect(text).not.toContain('the same food in the same container');
    }
    expect(scenePrompt(oak, fine, 'plate')).not.toContain('WHOLE BOX');
    expect(studioPrompt(true, 'foam')).toContain('transparent background');
  });
  it('is centred when the camera would move too, and says why', () => {
    expect(planFor(big, { ...ok, bowl: true }, { look: 'oak', framing: 'above' }, 'plate')).toMatchObject({ framing: 'centre', notes: [expect.stringContaining('From above')] });
    expect(planFor(big, ok, { look: 'oak', framing: 'low' }, 'takeaway')).toMatchObject({ framing: 'centre' });
    expect(planFor(big, ok, { look: 'oak', framing: 'table' }, 'pizza')).toMatchObject({ framing: 'table', notes: [] });
  });
  it('is part of the look’s name', () => {
    expect(lookName(oak, 'pizza')).toBe('Oak table, centred, in a pizza box');
    expect(lookName(oak)).toBe('Oak table, centred');
  });
});
