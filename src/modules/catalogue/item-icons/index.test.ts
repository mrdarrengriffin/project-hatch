import { describe, expect, it } from 'vitest';
import { iconName, iconParts, isIconValue, suggestIcon } from '.';
import { DRAWINGS } from './drawings';
import { ICONS } from '.';

describe('item icons', () => {
  it('has a drawing for every icon, and no drawing without a name', () => {
    expect(ICONS.map((i) => i.id).sort()).toEqual(Object.keys(DRAWINGS).sort());
    for (const svg of Object.values(DRAWINGS)) expect(svg).toMatch(/^<svg [^>]*viewBox="0 0 64 64"/);
  });

  it('reads stored values, crossed out or not', () => {
    expect(iconParts('cheese')).toEqual({ id: 'cheese', crossed: false });
    expect(iconParts('no:onion')).toEqual({ id: 'onion', crossed: true });
    expect(iconParts('no:nothing')).toBeNull();
    expect(isIconValue('')).toBe(false);
    expect(iconName('no:onion')).toBe('No onion');
  });

  it('suggests an icon from the name', () => {
    expect(suggestIcon('Extra cheese')).toBe('cheese');
    expect(suggestIcon('Double')).toBe('burger-2');
    expect(suggestIcon('No onion')).toBe('no:onion');
    expect(suggestIcon('Without lettuce')).toBe('no:lettuce');
    expect(suggestIcon('Onion rings')).toBe('onion-rings');
    expect(suggestIcon('Garlic mayo')).toBe('dip-garlic');
    expect(suggestIcon('Mushrooms')).toBe('mushroom');
    expect(suggestIcon('12"')).toBe('pizza-m');
    expect(suggestIcon('Can of Coke')).toBe('can');
  });

  it('settles a bare size word from the dish', () => {
    expect(suggestIcon('Large', 'Margherita pizza')).toBe('pizza-l');
    expect(suggestIcon('Regular', 'Fries')).toBe('fries-m');
    expect(suggestIcon('Small', 'Soft drink')).toBe('cup-s');
    expect(suggestIcon('Large', 'Chicken curry')).toBeNull();
  });

  it('matches whole words only', () => {
    expect(suggestIcon('Shamrock shake')).toBeNull();
  });
});

describe('iconHtml', () => {
  it('gives each copy its own ids, references included', async () => {
    const { iconHtml } = await import('./render');
    const svg = '<svg><defs><path id="a"/><clipPath id="c"><use href="#a"/></clipPath></defs><g clip-path="url(#c)"/></svg>';
    const one = iconHtml(svg);
    const two = iconHtml(svg);
    const ids = (h: string) => [...h.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids(one)).not.toEqual(ids(two));
    for (const h of [one, two]) {
      const [a, c] = ids(h);
      expect(h).toContain(`href="#${a}"`);
      expect(h).toContain(`url(#${c})`);
    }
  });
});
