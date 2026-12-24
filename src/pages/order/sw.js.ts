import type { APIRoute } from 'astro';

/**
 * Shows the notifications customers asked for, and opens their order when tapped (#59, D90). It keeps no pages: the menu
 * must always be the live one. Served from here, not a bundle, as its address must never change.
 */
const WORKER = `
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(m.title || 'Your order', { body: m.body || '', icon: '/order/icon.png', tag: m.url || 'order', renotify: true, data: m.url || '/order' }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data, self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((open) => {
    const there = open.find((c) => new URL(c.url).pathname === url.pathname);
    return there ? there.focus() : self.clients.openWindow(url.href);
  }));
});
`;

export const GET: APIRoute = () =>
  new Response(WORKER, { headers: { 'content-type': 'text/javascript; charset=utf-8', 'service-worker-allowed': '/order', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' } });
