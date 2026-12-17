import { z } from 'astro/zod';
import { BUSINESS_STATUSES } from '~/db/schema';

/**
 * Subdomains a business can never have: the platform's own (`auth`, `console`, D46) and names that would confuse
 * people or be useful later.
 */
export const RESERVED_SLUGS = new Set([
  'auth', 'console', 'www', 'admin', 'api', 'app', 'mail', 'email', 'help', 'support', 'status', 'docs', 'blog',
  'billing', 'static', 'assets', 'cdn', 'test', 'staging', 'dev', 'hatch',
]);

/** Why a subdomain can't be used, or null when it can (uniqueness is checked against the database separately). */
export function slugProblem(slug: string): string | null {
  if (slug.length < 3 || slug.length > 30) return 'Use 3 to 30 characters.';
  if (!/^[a-z0-9-]+$/.test(slug)) return 'Use lower-case letters, numbers and hyphens only.';
  if (slug.startsWith('-') || slug.endsWith('-') || slug.includes('--')) return 'Hyphens go between words.';
  if (RESERVED_SLUGS.has(slug)) return 'That address is reserved.';
  return null;
}

/** A suggested subdomain from the business's name: "Smokin' Joe's BBQ" → "smokin-joes-bbq". */
export function slugFromName(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
    .replace(/-+$/, '');
}

const name = z.string().trim().min(1, 'Enter a name.').max(100);
const email = z.string().trim().toLowerCase().max(200).pipe(z.email('Enter a valid email.'));

export const newBusinessInput = z.object({
  name,
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .superRefine((s, ctx) => {
      const problem = slugProblem(s);
      if (problem) ctx.addIssue({ code: 'custom', message: problem });
    }),
  ownerName: name,
  ownerEmail: email,
});
export type NewBusinessInput = z.infer<typeof newBusinessInput>;

export const businessDetailsInput = z.object({
  status: z.enum(BUSINESS_STATUSES),
  notes: z.string().trim().max(5000),
});

export const ownerInviteInput = z.object({ name, email });
