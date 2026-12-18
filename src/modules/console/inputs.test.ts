import { z } from 'astro/zod';
import { describe, expect, it } from 'vitest';
import { newBusinessInput, passwordChangeInput, slugFromName, slugProblem } from './inputs';

describe('business addresses', () => {
  it('accepts plain lower-case names', () => {
    expect(slugProblem('smokin-joes')).toBeNull();
    expect(slugProblem('pizza24')).toBeNull();
  });

  it('refuses short, long, odd and reserved ones', () => {
    expect(slugProblem('ab')).toMatch(/3 to 30/);
    expect(slugProblem('a'.repeat(31))).toMatch(/3 to 30/);
    expect(slugProblem('Big_Truck')).toMatch(/lower-case/);
    expect(slugProblem('-truck')).toMatch(/Hyphens/);
    expect(slugProblem('big--truck')).toMatch(/Hyphens/);
    expect(slugProblem('console')).toMatch(/reserved/);
    expect(slugProblem('auth')).toMatch(/reserved/);
  });

  it('suggests one from the business name', () => {
    expect(slugFromName("Smokin' Joe’s BBQ")).toBe('smokin-joes-bbq');
    expect(slugFromName('  Crêpe & Café  ')).toBe('crepe-cafe');
    expect(slugFromName('x'.repeat(40))).toHaveLength(30);
  });
});

describe('new business form', () => {
  it('tidies what was typed', () => {
    const r = newBusinessInput.parse({ name: ' Taco Van ', slug: ' Taco-Van ', ownerName: 'Ash', ownerEmail: ' ASH@Example.test ' });
    expect(r).toEqual({ name: 'Taco Van', slug: 'taco-van', ownerName: 'Ash', ownerEmail: 'ash@example.test' });
  });

  it('says which fields are wrong', () => {
    const r = newBusinessInput.safeParse({ name: '', slug: 'console', ownerName: 'Ash', ownerEmail: 'nope' });
    expect(r.success).toBe(false);
    const fields = z.flattenError(r.error!).fieldErrors;
    expect(Object.keys(fields).sort()).toEqual(['name', 'ownerEmail', 'slug']);
  });
});

describe('changing your password', () => {
  const problems = (v: Record<string, string>) => {
    const r = passwordChangeInput.safeParse(v);
    return r.success ? {} : z.flattenError(r.error).fieldErrors;
  };

  it('accepts a long enough new password typed twice', () => {
    expect(problems({ current: 'old-password', password: 'a-new-password', confirm: 'a-new-password' })).toEqual({});
  });

  it('needs the current one, a long enough new one, and both new ones the same', () => {
    expect(problems({ current: '', password: 'short', confirm: 'short' })).toEqual({
      current: ['Enter your current password.'],
      password: ['Use at least 10 characters.'],
    });
    expect(problems({ current: 'old-password', password: 'a-new-password', confirm: 'a-new-passwor' })).toEqual({
      confirm: ['The two new passwords don’t match.'],
    });
  });

  it('refuses the password you already have', () => {
    expect(problems({ current: 'same-password', password: 'same-password', confirm: 'same-password' })).toEqual({
      password: ['Choose a password you aren’t using now.'],
    });
  });
});
