import type { APIRoute } from 'astro';
import { getDb } from '~/server/db';
import { log } from '~/server/log';
import { ISSUE_STATUSES, type IssueStatus } from '~/modules/issues/rules';
import { setIssueStatus } from '~/modules/issues/service';

/** A reported issue moves on (#41): Received, Looking into it, Fixed. Staff see it in their list. */
export const POST: APIRoute = async ({ request, locals, redirect }) => {
  if (!locals.user) return new Response('Sign in required', { status: 401 });
  const form = await request.formData();
  const id = String(form.get('id') ?? '').slice(0, 64);
  const status = String(form.get('status') ?? '') as IssueStatus;
  if (!id || !ISSUE_STATUSES.includes(status)) return new Response('Bad request', { status: 400 });
  await setIssueStatus(getDb(), id, status);
  log.info('Reported issue status changed', { issue: id, status });
  const back = String(form.get('back') ?? '');
  return redirect(back.startsWith('/') && !back.startsWith('//') ? back : '/issues');
};
