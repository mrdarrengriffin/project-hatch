import { z } from 'astro/zod';
import { parsePricePence } from '~/modules/catalogue/inputs';
import { percentToBp } from '~/modules/catalogue/vat';

/** The Console's billing forms (#26): a business's terms, Hatch's invoice details, and marking an invoice. */

const percent = (label: string) =>
  z.string().transform((s, ctx) => {
    const bp = percentToBp(s);
    if (bp === null || bp > 10_000) {
      ctx.addIssue({ code: 'custom', message: `Enter the ${label} as a percentage, like 2.5.` });
      return z.NEVER;
    }
    return bp;
  });

export const billingAccountInput = z.object({
  on: z.boolean(),
  feeBp: percent('fee'),
  minimumPence: z.string().transform((s, ctx) => {
    if (!s.trim()) return null;
    const pence = parsePricePence(s);
    if (pence === null) {
      ctx.addIssue({ code: 'custom', message: 'Enter an amount like 25.00, or leave it blank for none.' });
      return z.NEVER;
    }
    return pence;
  }),
  billFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the date billing starts.'),
});

export const billingAccountFromForm = (form: FormData) => ({
  on: form.get('on') === 'on',
  feeBp: String(form.get('fee') ?? ''),
  minimumPence: String(form.get('minimum') ?? ''),
  billFrom: String(form.get('billFrom') ?? ''),
});

export const platformBillingInput = z.object({
  vatBp: percent('VAT rate'),
  name: z.string().trim().max(100, 'Keep it to 100 characters.'),
  address: z.string().trim().max(300, 'Keep it to 300 characters.'),
  vatNumber: z.string().trim().max(20, 'Keep it to 20 characters.'),
});

export const platformBillingFromForm = (form: FormData) => ({
  vatBp: String(form.get('vat') ?? '0'),
  name: String(form.get('name') ?? ''),
  address: String(form.get('address') ?? ''),
  vatNumber: String(form.get('vatNumber') ?? ''),
});

export const invoiceStatusInput = z.object({
  id: z.string().min(1),
  status: z.enum(['due', 'paid', 'void']),
  note: z.string().trim().max(200, 'Keep it to 200 characters.'),
});
