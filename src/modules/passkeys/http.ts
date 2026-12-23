import type { APIContext } from 'astro';
import { env } from 'cloudflare:workers';
import { z } from 'astro/zod';
import { signedInLately, startSession } from '~/server/auth/auth';
import { safeNextPath } from '~/server/auth/guard';
import { clientAddress } from '~/server/client-address';
import { getDb } from '~/server/db';
import { AppError } from '~/server/errors';
import { b64url } from '~/server/crypto';
import { reportProblem } from '~/modules/problems/service';
import { addPasskey, listPasskeys, newChallenge, signInWithPasskey, type Place } from './service';
import { ES256, RS256 } from './webauthn';

/**
 * What the browser calls to make and use passkeys (D77): `POST /passkeys/<step>`, the same on a business's address and
 * on the Console. JSON only, which another site can't send without asking first.
 */

const part = z.string().regex(/^[\w-]+$/).max(4000);
const answer = z.object({ id: part.max(1400), clientData: part, authenticatorData: part, signature: part, next: z.string().max(500).optional() });
const fresh = z.object({ id: part.max(1400), clientData: part, authenticatorData: part, publicKey: part, algorithm: z.union([z.literal(ES256), z.literal(RS256)]), name: z.string().max(100) });

export async function passkeyStep(context: APIContext, tenantId: string | null): Promise<Response> {
  const { request, params, url, session, locals } = context;
  if (!request.headers.get('content-type')?.startsWith('application/json')) return Response.json({ error: 'Send JSON.' }, { status: 415 });
  const db = getDb();
  const place: Place = { url, tenantId };
  const home = tenantId ? '/admin' : '/';
  try {
    const body: unknown = await request.json().catch(() => null);
    switch (params.step) {
      case 'sign-in-options': {
        // Each one is stored for five minutes, so one address can't ask without end. Missing in tests.
        const limiter = env.PHONE_ORDER_LIMIT as RateLimit | undefined;
        if (limiter && !(await limiter.limit({ key: `passkey:${clientAddress(request)}` })).success) throw new AppError('Too many attempts. Please wait a minute and try again.', 'forbidden');
        return Response.json({ challenge: await newChallenge(place, null), rpId: url.hostname });
      }
      case 'sign-in': {
        const sent = answer.parse(body);
        const user = await signInWithPasskey(db, place, sent);
        await startSession(session, db, user.id);
        return Response.json({ next: safeNextPath(sent.next, home) });
      }
      case 'add-options': {
        const user = await mayChange(context);
        const mine = await listPasskeys(db, user.id);
        return Response.json({
          challenge: await newChallenge(place, user.id),
          rp: { id: url.hostname, name: locals.tenant?.name ?? 'Console' },
          user: { id: b64url(new TextEncoder().encode(user.id)), name: user.email, displayName: user.name },
          have: mine.filter((p) => p.host === url.hostname).map((p) => p.credentialId),
        });
      }
      case 'add': {
        const user = await mayChange(context);
        await addPasskey(db, place, user.id, fresh.parse(body));
        return Response.json({ ok: true });
      }
    }
    return Response.json({ error: 'Not found' }, { status: 404 });
  } catch (e) {
    if (e instanceof AppError) return Response.json({ error: e.message }, { status: e.code === 'forbidden' ? 403 : 400 });
    if (e instanceof z.ZodError) return Response.json({ error: 'That passkey couldn’t be read. Please try again.' }, { status: 400 });
    await reportProblem(db, tenantId, 'error', 'A passkey request failed', e);
    return Response.json({ error: 'Something went wrong. Please try again.' }, { status: 500 });
  }
}

/** Changing how someone signs in: themselves, just signed in, so an unlocked laptop isn't enough. */
async function mayChange({ locals, session }: APIContext) {
  const { user } = locals;
  if (!user || user.supporting) throw new AppError('Please sign in.', 'forbidden');
  if (!(await signedInLately(session))) throw new AppError('Please sign in again first.', 'forbidden');
  return user;
}
