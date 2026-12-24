import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import { imageUrl } from '~/server/media/images';
import { currentBrand } from '~/modules/tenancy/service';
import { ctxFrom } from '~/server/context';
import { log } from '~/server/log';

/** The business's logo as a Home Screen icon: square, on white (an iPhone shows see-through parts as black). */
export const GET: APIRoute = async ({ locals }) => {
  const { logoKey } = await currentBrand(ctxFrom(locals));
  const logo = logoKey && (await env.MEDIA.get(logoKey));
  if (!logo) return new Response('Not found', { status: 404 });
  try {
    // The adapter adds this binding, so it isn't in the generated types.
    const images = (env as unknown as { IMAGES: ImagesBinding }).IMAGES;
    const icon = await images.input(logo.body).transform({ width: 512, height: 512, fit: 'pad', background: '#ffffff' }).output({ format: 'image/png' });
    return new Response(icon.image(), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' } });
  } catch (error) {
    log.error('Could not make the Home Screen icon', error, { logoKey });
    return new Response(null, { status: 302, headers: { location: imageUrl(logoKey) ?? '/order' } });
  }
};
