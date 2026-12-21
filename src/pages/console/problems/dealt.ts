import type { APIRoute } from 'astro';
import { getDb } from '~/server/db';
import { log } from '~/server/log';
import { markDealtWith } from '~/modules/problems/service';

/** "Dealt with" on a problem (#41): every current one of that kind leaves the lists until it happens again. */
export const POST: APIRoute = async ({ request, locals, redirect }) => {
  if (!locals.user) return new Response('Sign in required', { status: 401 });
  const form = await request.formData();
  const field = (k: string) => String(form.get(k) ?? '').slice(0, 300);
  const n = await markDealtWith(getDb(), { tenantId: field('tenant') || null, source: field('source'), kind: field('kind') }, `platform:${locals.user.id}`);
  log.info('Problem marked dealt with', { source: field('source'), kind: field('kind'), business: field('tenant') || null, rows: n });
  // Back only to a Console page of our own.
  const back = field('back');
  return redirect(back.startsWith('/') && !back.startsWith('//') ? back : '/health');
};
