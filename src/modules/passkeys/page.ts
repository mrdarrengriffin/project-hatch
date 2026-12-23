import type { AstroGlobal } from 'astro';
import { passwordChangeInput } from '~/modules/console/inputs';
import { zodProblem, type FormProblem } from '~/server/admin/forms';
import { endOtherSessions, signedInLately } from '~/server/auth/auth';
import { hasPassword } from '~/server/auth/password';
import { getDb } from '~/server/db';
import { AppError } from '~/server/errors';
import { changeOwnPassword, own, turnOffPassword } from './account';
import { listPasskeys, removePasskey, type Passkey } from './service';

export interface OwnSignIn {
  passkeys: Passkey[];
  password: boolean;
  /** They signed in minutes ago, so they may change how they sign in. */
  lately: boolean;
  problem: FormProblem | null;
  /** A form worked: go here. */
  redirect: string | null;
}

/** Runs whichever form of `SignInMethods.astro` was posted, and what the page shows. */
export async function ownSignIn(astro: AstroGlobal, back: string): Promise<OwnSignIn> {
  const db = getDb();
  const { id } = astro.locals.user!;
  const host = astro.url.hostname;
  const lately = await signedInLately(astro.session);
  let problem: FormProblem | null = null;
  if (astro.request.method === 'POST') {
    const form = await astro.request.formData();
    const text = (name: string) => String(form.get(name) ?? '');
    try {
      const user = await own(db, id);
      const intent = text('intent');
      if (intent === 'password') {
        const parsed = passwordChangeInput.safeParse({ current: hasPassword(user.passwordHash) ? text('current') : '-', password: text('password'), confirm: text('confirm') });
        if (parsed.success) await changeOwnPassword(db, id, parsed.data.current, parsed.data.password, lately);
        else problem = zodProblem(parsed.error);
      } else {
        if (!lately) throw new AppError('Please sign in again first.', 'forbidden');
        if (intent === 'remove-passkey') await removePasskey(db, user, text('passkey'), hasPassword(user.passwordHash), host);
        else if (intent === 'no-password') await turnOffPassword(db, id, host);
        else throw new AppError('Unknown form.', 'invalid');
      }
      if (!problem) {
        // Everywhere else is signed out; here carries on, without counting as a new sign-in.
        const epoch = await endOtherSessions(db, id);
        await astro.session?.regenerate();
        astro.session?.set('epoch', epoch);
        return { passkeys: [], password: true, lately, problem: null, redirect: `${back}?note=saved` };
      }
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      problem = { message: e.message, fields: e.code === 'invalid' ? { current: e.message } : {} };
    }
    astro.response.status = 400;
  }
  const [user, passkeys] = await Promise.all([own(db, id), listPasskeys(db, id)]);
  return { passkeys, password: hasPassword(user.passwordHash), lately, problem, redirect: null };
}
