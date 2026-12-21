import type { APIRoute } from 'astro';
import { getDb } from '~/server/db';
import { listBusinesses } from '~/modules/console/service';
import { listLogs } from '~/modules/logs/service';
import { logFilter, logRow, readLogQuery } from '~/modules/logs/view';

/** The Logs page's live view (#41): lines newer than `after`, with the page's filters. Platform users only. */
export const GET: APIRoute = async ({ url, locals }) => {
  if (!locals.user) return Response.json({ error: 'unauthorised' }, { status: 401 });
  const db = getDb();
  const after = Number(url.searchParams.get('after')) || 0;
  const [lines, businesses] = await Promise.all([listLogs(db, { ...logFilter(readLogQuery(url.searchParams), after), limit: 200 }), listBusinesses(db)]);
  const names = new Map(businesses.map((b) => [b.tenant.id, b.tenant.name]));
  return Response.json({ rows: lines.map((l) => logRow(l, names)) });
};
