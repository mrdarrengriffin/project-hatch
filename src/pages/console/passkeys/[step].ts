import type { APIRoute } from 'astro';
import { passkeyStep } from '~/modules/passkeys/http';

/** Passkeys on the Console (D77): platform users only. */
export const POST: APIRoute = (context) => passkeyStep(context, null);
