import type { APIRoute } from 'astro';
import { currentBrand } from '~/modules/tenancy/service';
import { ctxFrom } from '~/server/context';

/**
 * The ordering page on a customer's Home Screen (#59, D90): the business's own name and logo, never the platform's. Added
 * from an order's page, it opens on that order, where they can then allow notifications.
 */
export const GET: APIRoute = async ({ locals, url }) => {
  const brand = await currentBrand(ctxFrom(locals));
  const order = url.searchParams.get('order') ?? '';
  const manifest = {
    id: '/order',
    name: brand.name,
    short_name: brand.name,
    start_url: /^[0-9a-f-]{36}$/.test(order) ? `/order/home?order=${order}` : '/order/home',
    scope: '/order',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff',
    icons: brand.logoKey ? [{ src: '/order/icon.png', sizes: '512x512', type: 'image/png' }] : [],
  };
  return new Response(JSON.stringify(manifest), { headers: { 'content-type': 'application/manifest+json', 'cache-control': 'no-store' } });
};
