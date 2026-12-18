import { describe, expect, it } from 'vitest';
import { recipeLineInput } from './inputs';

const id = '00000000-0000-4000-8000-000000000001';
const issue = (v: unknown) => recipeLineInput.safeParse(v).error?.issues[0];

describe('recipe line input', () => {
  it('says why a quantity is refused, on the quantity field', () => {
    expect(issue({ target: 'variation', targetId: id, ingredientId: id, qty: '0' })).toMatchObject({ message: 'Enter a quantity.', path: ['qty'] });
    expect(issue({ target: 'variation', targetId: id, ingredientId: id, qty: '-1' })).toMatchObject({ message: 'A size uses a positive amount.' });
    expect(issue({ target: 'modifier', targetId: id, ingredientId: id, qty: '-1' })).toBeUndefined();
  });
});
