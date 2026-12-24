import { z } from 'astro/zod';
import type { OrderStatus } from './service';

/** The account's order statuses (shared by its brands). Tapping on the KDS moves an order to the next one. */
export const statusInput = z.object({
  id: z.string().min(1).nullish(),
  name: z.string().trim().min(1, 'Enter a name.').max(40),
  colour: z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Pick a colour.'),
  alerting: z.boolean(),
  closed: z.boolean(),
  customerVisible: z.boolean(),
  ready: z.boolean().default(false),
});
export type StatusInput = z.output<typeof statusInput>;

/** An order flow needs somewhere to start and somewhere to finish. */
export function statusProblem(statuses: readonly Pick<OrderStatus, 'closed'>[]): string | null {
  if (!statuses.some((s) => !s.closed)) return 'Keep at least one open status (orders start in the first one).';
  if (!statuses.some((s) => s.closed)) return 'Keep at least one closed status (orders leave the KDS there).';
  return null;
}
