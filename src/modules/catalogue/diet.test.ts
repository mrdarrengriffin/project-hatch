import { describe, expect, it } from 'vitest';
import { dishForFilter, dishSuits, extraSuits, whyNot } from './diet';

describe('dishSuits', () => {
  it('suits only what the dish is tagged with', () => {
    expect(dishSuits([], [])).toEqual([]);
    expect(dishSuits(['vegetarian'], ['milk'])).toEqual(['vegetarian']);
    expect(dishSuits(['spicy'], [])).toEqual([]);
  });
  it('counts vegan as vegetarian too', () => {
    expect(dishSuits(['vegan'], [])).toEqual(['vegetarian', 'vegan']);
  });
  it("doesn't trust a tag its allergens contradict", () => {
    expect(dishSuits(['vegan'], ['milk'])).toEqual(['vegetarian']);
    expect(dishSuits(['vegetarian'], ['fish'])).toEqual([]);
  });
});

describe('extraSuits', () => {
  it('follows the setting', () => {
    expect(extraSuits('vegan', [])).toEqual(['vegetarian', 'vegan']);
    expect(extraSuits('vegetarian', [])).toEqual(['vegetarian']);
    expect(extraSuits('meat', [])).toEqual([]);
  });
  it('suits nothing while not set (#46)', () => {
    expect(extraSuits('unset', [])).toEqual([]);
  });
  it('rules diets out from allergens', () => {
    expect(extraSuits('vegan', ['milk'])).toEqual(['vegetarian']);
    expect(extraSuits('vegan', ['eggs', 'gluten'])).toEqual(['vegetarian']);
    expect(extraSuits('vegan', ['crustaceans'])).toEqual([]);
  });
});

describe('dishForFilter (#46)', () => {
  const extra = (allergens: string[], suits: string[], isDefault = false) => ({ allergens, suits, isDefault }) as never;
  const vegan = { allergens: [], suits: ['vegetarian', 'vegan'] } as never;
  it('is the dish itself when nothing comes with it', () => {
    expect(dishForFilter({ allergens: ['milk'], suits: ['vegetarian'] }, [{ minSelect: 0, modifiers: [extra(['eggs'], [])] }])).toEqual({ allergens: ['milk'], suits: ['vegetarian'] });
  });
  it('counts a default extra', () => {
    expect(dishForFilter(vegan, [{ minSelect: 0, modifiers: [extra(['milk'], ['vegetarian'], true)] }])).toEqual({ allergens: ['milk'], suits: ['vegetarian'] });
  });
  it("counts what every option of a required list has, not what only some do", () => {
    const buns = { minSelect: 1, modifiers: [extra(['gluten', 'sesame'], ['vegetarian', 'vegan']), extra(['gluten'], ['vegetarian', 'vegan'])] };
    expect(dishForFilter(vegan, [buns])).toEqual({ allergens: ['gluten'], suits: ['vegetarian', 'vegan'] });
  });
  it('keeps a diet one option of a required list suits', () => {
    const fillings = { minSelect: 1, modifiers: [extra([], []), extra([], ['vegetarian'])] };
    expect(dishForFilter(vegan, [fillings]).suits).toEqual(['vegetarian']);
    expect(dishForFilter(vegan, [{ minSelect: 1, modifiers: [extra([], [])] }]).suits).toEqual([]);
  });
});

describe('whyNot', () => {
  const dish = { allergens: ['milk' as const], suits: ['vegetarian' as const], checked: true };
  const needs = (eats: 'vegan' | 'vegetarian' | null, ...avoid: ('milk' | 'gluten')[]) => ({ eats, avoid: new Set(avoid) });
  it('has nothing to say when the dish suits', () => {
    expect(whyNot(dish, needs('vegetarian', 'gluten'))).toEqual({ diet: '', contains: [], ask: '' });
  });
  it('says each reason', () => {
    expect(whyNot(dish, needs('vegan', 'milk', 'gluten'))).toEqual({ diet: 'Not vegan', contains: ['milk'], ask: '' });
  });
  it('counts what comes with the dish whatever is picked', () => {
    expect(whyNot({ ...dish, filterAllergens: ['milk', 'gluten'] }, needs(null, 'gluten')).contains).toEqual(['gluten']);
  });
  it('never calls a dish safe when nobody checked its allergens (D68)', () => {
    const unchecked = { ...dish, allergens: [], checked: false };
    expect(whyNot(unchecked, needs(null, 'milk')).ask).toBe('Ask us about allergens');
    expect(whyNot(unchecked, needs('vegetarian')).ask).toBe('');
  });
});
