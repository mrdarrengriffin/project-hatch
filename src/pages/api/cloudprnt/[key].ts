import type { APIRoute } from 'astro';
import { ctxFrom } from '~/server/context';
import { printerRequest } from '~/modules/printing/service';

/**
 * Star CloudPRNT's first address (D33), before printer providers: printers in the field are set to it, so it stays
 * as another way to reach `/api/printers/star/<printer key>`.
 */
export const ALL: APIRoute = ({ locals, params, request }) => printerRequest(ctxFrom(locals), 'star', params.key ?? '', request);
