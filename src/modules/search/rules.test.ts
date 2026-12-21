import { describe, expect, it } from 'vitest';
import { best, normalise, orderNumber, score } from './rules';

describe('search rules', () => {
  it('normalises', () => {
    expect(normalise('  Jalapeños!  ')).toBe('jalapenos');
    expect(normalise('Truffle & parmesan')).toBe('truffle parmesan');
  });

  it('scores a start above a word above a part', () => {
    expect(score('fri', 'Fries')).toBe(3);
    expect(score('fri', 'Loaded Fries')).toBe(2);
    expect(score('ies', 'Loaded Fries')).toBe(1);
    expect(score('xyz', 'Fries')).toBe(0);
  });

  it('finds a field by its help as well as its name', () => {
    expect(score('gratuity', 'Tips', 'ask customers for a gratuity')).toBe(2);
  });

  it('finds a word from its plural', () => {
    expect(score('tips', 'Ask for a tip on the card machine')).toBe(2);
    expect(score('tips', 'Tipping')).toBe(2);
  });

  it('needs every word of the query', () => {
    expect(score('loaded fries', 'Loaded Fries')).toBe(3);
    expect(score('loaded pizza', 'Loaded Fries')).toBe(0);
  });

  it('reads order numbers', () => {
    expect(orderNumber('42')).toBe(42);
    expect(orderNumber('#42')).toBe(42);
    expect(orderNumber('Order 42')).toBe(42);
    expect(orderNumber('42 fries')).toBeNull();
  });

  it('keeps the best matches, in order', () => {
    const names = ['Loaded Fries', 'Fries', 'Cola', 'Curly fries'];
    expect(best('fries', names, (n) => [n, ''], 2)).toEqual(['Fries', 'Loaded Fries']);
  });
});
