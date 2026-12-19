import { describe, expect, it } from 'vitest';
import { billingAccountInput, platformBillingInput } from './inputs';

describe('billing inputs', () => {
  it('reads a business’s terms', () => {
    expect(billingAccountInput.parse({ on: true, feeBp: '2.5', minimumPence: '25', billFrom: '2027-01-01' })).toEqual({ on: true, feeBp: 250, minimumPence: 2500, billFrom: '2027-01-01' });
    expect(billingAccountInput.parse({ on: false, feeBp: '0', minimumPence: '', billFrom: '2027-01-01' }).minimumPence).toBeNull();
    expect(billingAccountInput.safeParse({ on: true, feeBp: 'lots', minimumPence: '', billFrom: '2027-01-01' }).success).toBe(false);
    expect(billingAccountInput.safeParse({ on: true, feeBp: '101', minimumPence: '', billFrom: '2027-01-01' }).success).toBe(false);
  });
  it('reads Hatch’s invoice details', () => {
    expect(platformBillingInput.parse({ vatBp: '20', name: ' Example Ltd ', address: '1 Road', vatNumber: '' })).toEqual({ vatBp: 2000, name: 'Example Ltd', address: '1 Road', vatNumber: '' });
  });
});
