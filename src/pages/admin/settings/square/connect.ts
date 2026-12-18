import type { APIRoute } from 'astro';

/** Before card providers (D49), Connect Square started here. */
export const GET: APIRoute = ({ url, redirect }) => redirect(`/admin/settings/payments/connect/square${url.search}`, 303);
