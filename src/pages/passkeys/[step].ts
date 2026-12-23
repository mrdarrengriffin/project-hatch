import type { APIRoute } from 'astro';
import { passkeyStep } from '~/modules/passkeys/http';

/** Passkeys on a business's own address (D77). */
export const POST: APIRoute = (context) => passkeyStep(context, context.locals.tenant.id);
