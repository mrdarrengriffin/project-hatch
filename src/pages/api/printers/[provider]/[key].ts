import type { APIRoute } from 'astro';
import { ctxFrom } from '~/server/context';
import { printerRequest } from '~/modules/printing/service';

/** Where printers call Hatch (D33): `/api/printers/<provider>/<printer key>`; the provider speaks its protocol. */
export const ALL: APIRoute = ({ locals, params, request }) => printerRequest(ctxFrom(locals), params.provider ?? '', params.key ?? '', request);
