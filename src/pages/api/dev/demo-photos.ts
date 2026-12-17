import type { APIRoute } from 'astro';
import { and, eq } from 'drizzle-orm';
import { env } from 'cloudflare:workers';
import { items } from '~/db/schema';
import { notifyTruck } from '~/modules/live/notify';
import { ctxFrom } from '~/server/context';
import { storeImage } from '~/server/media/images';

/**
 * Dev only: give the demo menu's items photos (`POST /api/dev/demo-photos`), so the kiosk looks as it will with a
 * real menu. Free Unsplash photos (Unsplash License), fetched and stored like an upload. Items that already have a
 * photo are left alone (unless the file is missing). Doesn't exist in a production build.
 */
const unsplash = (id: string) => `https://images.unsplash.com/photo-${id}?w=800&q=75&fm=jpg&fit=crop`;
const PHOTOS: Record<string, string> = {
  i_classic: unsplash('1568901346375-23c9450c58cd'),
  i_chicken: unsplash('1626082927389-6cd097cdc6ec'),
  i_halloumi: unsplash('1586190848861-99aa4a171e90'),
  i_margh: unsplash('1513104890138-7c749659a591'),
  i_pepperoni: unsplash('1565299624946-b28f40a0ae38'),
  i_fries: unsplash('1573080496219-bb080dd4f877'),
  i_loaded: unsplash('1630384060421-cb20d0e0649d'),
  i_rings: unsplash('1630825533949-74f62f54553a'),
  i_cola: unsplash('1554866585-cd94860890b7'),
  i_lemon: unsplash('1763379978357-482f322c93f5'),
  i_water: unsplash('1523362628745-0c100150b504'),
};

export const POST: APIRoute = async ({ locals }) => {
  if (!import.meta.env.DEV) return new Response('Not found', { status: 404 });
  const ctx = ctxFrom(locals);
  const added: string[] = [];
  const failed: string[] = [];
  for (const [id, url] of Object.entries(PHOTOS)) {
    const where = and(eq(items.tenantId, ctx.tenantId), eq(items.id, id));
    const [item] = await ctx.db.select({ imageKey: items.imageKey }).from(items).where(where);
    // Skip items with a photo, unless its file has gone missing.
    if (!item || (item.imageKey && (await env.MEDIA.head(item.imageKey)))) continue;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      const key = await storeImage(env.MEDIA, ctx.tenantId, new File([await res.arrayBuffer()], `${id}.jpg`));
      await ctx.db.update(items).set({ imageKey: key }).where(where);
      added.push(id);
    } catch {
      failed.push(id);
    }
  }
  if (added.length) await notifyTruck(ctx.tenantId, { type: 'menu.changed' });
  return Response.json({ added, failed });
};
