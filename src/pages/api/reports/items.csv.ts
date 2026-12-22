import type { APIRoute } from 'astro';
import { businessToday } from '~/modules/settings/service';
import { ctxFrom } from '~/server/context';
import { buildReport } from '~/modules/reports/service';
import { toCsv } from '~/modules/reports/summarise';
import { currentBrand } from '~/modules/tenancy/service';

const day = (v: string | null, today: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : today);
const pounds = (p: number) => (p / 100).toFixed(2);

/** Item sales for a brand and date range, as CSV (managers: guarded under /api/reports). */
export const GET: APIRoute = async ({ locals, url }) => {
  const ctx = ctxFrom(locals);
  const brand = await currentBrand(ctx);
  const today = await businessToday(ctx);
  const from = day(url.searchParams.get('from'), today);
  const to = day(url.searchParams.get('to'), today);
  const { items } = await buildReport(ctx, { brandId: brand.id, from, to });
  const csv = toCsv(
    ['Item', 'Category', 'Quantity', 'Sales (£)', 'Cost (£)', 'Margin (£)'],
    items.map((i) => [i.name, i.category, i.quantity, pounds(i.salesPence), pounds(i.costPence), pounds(i.salesPence - i.costPence)]),
  );
  return new Response(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${brand.slug}-items-${from}-to-${to}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
};
