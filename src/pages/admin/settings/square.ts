import type { APIRoute } from 'astro';

/** Square used to have its own settings page; Connect Square still returns here. Forward to Payments. */
export const GET: APIRoute = ({ url, redirect }) => redirect(`/admin/settings/payments${url.search}`, 303);
