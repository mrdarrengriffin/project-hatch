import { describe, expect, it } from 'vitest';
import { darkEdges, greys, manyShades, needsDark, threshold, toBits, visibleBox } from './logo';

/** A 40 × 20 picture with a 20 × 10 block in the middle. */
const [W, H] = [40, 20];
const picture = (block: number[], around: number[]) => {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d.set(x >= 10 && x < 30 && y >= 5 && y < 15 ? block : around, (y * W + x) * 4);
  return d;
};
const clear = [0, 0, 0, 0], white = [255, 255, 255, 255], black = [10, 10, 10, 255], yellow = [255, 214, 0, 255];
const blacks = (b: Uint8Array) => b.reduce((n, x) => n + x.toString(2).replaceAll('0', '').length, 0);

describe('a logo made ready in the browser', () => {
  it('trims see-through edges, and finds nothing in an empty picture', () => {
    expect(visibleBox(picture(black, clear), W, H)).toEqual({ x: 10, y: 5, width: 20, height: 10 });
    expect(visibleBox(picture(clear, clear), W, H)).toBeNull();
  });
  it('gives only a pale logo on nothing a dark background', () => {
    expect(needsDark(picture(white, clear))).toBe(true);
    expect(needsDark(picture(black, clear))).toBe(false);
    expect(needsDark(picture(black, white))).toBe(false);
  });
  it('prints the logo solid, whatever its colour, not its background', () => {
    for (const [block, around] of [[black, white], [black, clear], [yellow, white]] as const) {
      const g = greys(picture([...block], [...around]));
      expect(blacks(toBits(g, W, H, false))).toBe(200);
      expect(manyShades(g)).toBe(false);
    }
  });
  it('knows a dark background, to print it the other way round', () => {
    expect(darkEdges(greys(picture(white, black)), W, H)).toBe(true);
    expect(darkEdges(greys(picture(black, white)), W, H)).toBe(false);
  });
  it('shades a photo with dots, about as many as it is dark', () => {
    const fade = Float32Array.from({ length: W * H }, (_, i) => ((i % W) / (W - 1)) * 255);
    expect(manyShades(fade)).toBe(true);
    expect(blacks(toBits(fade, W, H, true)) / (W * H)).toBeCloseTo(0.5, 1);
    expect(threshold(fade)).toBeGreaterThan(100);
  });
});
