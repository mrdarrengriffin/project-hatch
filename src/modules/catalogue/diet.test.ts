import { describe, expect, it } from 'vitest';
import { dishSuits, extraSuits } from './diet';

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
  it('rules diets out from allergens', () => {
    expect(extraSuits('vegan', ['milk'])).toEqual(['vegetarian']);
    expect(extraSuits('vegan', ['eggs', 'gluten'])).toEqual(['vegetarian']);
    expect(extraSuits('vegan', ['crustaceans'])).toEqual([]);
  });
});
