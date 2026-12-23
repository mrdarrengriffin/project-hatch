import { describe, expect, it } from 'vitest';
import { clearHaze, contentBox, FILL, placement, whitenBackground } from './finish-photo';

/** A w × h RGBA image, white and opaque, with a dark opaque rectangle. */
function image(w: number, h: number, rect: { x: number; y: number; width: number; height: number } | null, transparent = false) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const inside = rect && x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height;
      data.set(inside ? [120, 80, 40, 255] : transparent ? [0, 0, 0, 0] : [255, 255, 255, 255], i);
    }
  }
  return data;
}

describe('finishing an AI photo', () => {
  it('finds the food on white', () => {
    expect(contentBox(image(100, 80, { x: 10, y: 20, width: 50, height: 30 }), 100, 80, false)).toEqual({ x: 10, y: 20, width: 50, height: 30 });
  });

  it('finds the food on transparent, ignoring haze once cleared', () => {
    const data = image(100, 100, { x: 30, y: 30, width: 20, height: 40 }, true);
    for (let i = 3; i < data.length; i += 4) if (data[i] === 0) data[i] = 10; // a 4 % haze everywhere
    clearHaze(data);
    expect(data[3]).toBe(0);
    expect(contentBox(data, 100, 100, true)).toEqual({ x: 30, y: 30, width: 20, height: 40 });
  });

  it('ignores a stray speck near the edge', () => {
    const data = image(200, 200, { x: 50, y: 50, width: 100, height: 100 });
    data.set([0, 0, 0, 255], (2 * 200 + 2) * 4); // one dark pixel at (2, 2)
    expect(contentBox(data, 200, 200, false)).toEqual({ x: 50, y: 50, width: 100, height: 100 });
  });

  it('makes the off-white background pure white, but not light parts inside the food', () => {
    const data = image(20, 20, { x: 5, y: 5, width: 10, height: 10 });
    for (let i = 0; i < data.length; i += 4) if (data[i] === 255) data.fill(250, i, i + 3); // background at 250
    data.fill(250, (10 * 20 + 10) * 4, (10 * 20 + 10) * 4 + 3); // a light pixel inside the food
    whitenBackground(data, 20, 20);
    expect([...data.subarray(0, 4)]).toEqual([255, 255, 255, 255]);
    expect(data[(10 * 20 + 10) * 4]).toBe(250);
  });

  it('gives null when there is only background', () => {
    expect(contentBox(image(50, 50, null), 50, 50, false)).toBeNull();
  });

  it('scales the longer side to the fill and centres', () => {
    const at = placement({ width: 400, height: 200 }, 'centre', 1000);
    expect(at).toEqual({ x: (1000 - 1000 * FILL) / 2, y: 300, width: 1000 * FILL, height: 400 });
  });

  it('frames a cut-out close in or to one side, always inside the picture', () => {
    expect(placement({ width: 400, height: 200 }, 'close', 1000)).toEqual({ x: 20, y: 260, width: 960, height: 480 });
    const side = placement({ width: 400, height: 200 }, 'side', 1000);
    expect(side.x).toBeGreaterThan(333);
    expect(side.x + side.width).toBeLessThan(1000);
  });
});
