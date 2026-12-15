import { describe, expect, it } from 'vitest';
import { statusInput, statusProblem } from './inputs';

describe('order statuses', () => {
  it('needs an open status to start in and a closed one to finish in', () => {
    expect(statusProblem([{ closed: false }, { closed: true }])).toBeNull();
    expect(statusProblem([{ closed: true }])).toMatch(/open status/);
    expect(statusProblem([{ closed: false }])).toMatch(/closed status/);
  });

  it('takes a name and a hex colour', () => {
    const base = { name: 'Cooking', alerting: false, closed: false, customerVisible: true };
    expect(statusInput.safeParse({ ...base, colour: '#dc2626' }).success).toBe(true);
    expect(statusInput.safeParse({ ...base, colour: 'red' }).success).toBe(false);
    expect(statusInput.safeParse({ ...base, name: ' ', colour: '#dc2626' }).success).toBe(false);
  });
});
