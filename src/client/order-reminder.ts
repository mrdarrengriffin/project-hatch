import { actions } from 'astro:actions';
import type { phoneWords } from './phone-language';
import { googleCalendarLink, reminderText, type ReminderFacts } from '~/modules/orders/calendar';

/**
 * "Want a reminder?" on an order's page (#59, D89, D90): in their calendar, or as notifications. The card is part of the
 * page that refreshes itself; the sheets aren't. This phone remembers what was chosen.
 */
type Words = ReturnType<typeof phoneWords>;
/** `before` 0: opened in Google Calendar. */
interface Added {
  at: number;
  before: number;
}

const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export function orderReminder(words: Words) {
  const sheet = (name: string) => document.querySelector<HTMLDialogElement>(`[data-sheet="${name}"]`)!;
  const [choose, calendar, push] = [sheet('choose'), sheet('calendar'), sheet('push')];
  const orderId = push.dataset.order!;
  const reminderKey = `reminder:${orderId}`, alertsKey = `alerts:${orderId}`;
  const card = () => document.querySelector<HTMLElement>('[data-reminder]');
  const part = (root: HTMLElement, name: string) => root.querySelector<HTMLElement>(`[data-${name}]`)!;

  const iPhone = /iphone|ipad|ipod/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const canNotify = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const onHomeScreen = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  // An iPhone only allows notifications from its Home Screen, so there we show how to add the page.
  const mustInstall = !canNotify && iPhone && !onHomeScreen;

  /** What this order's page offers now, on this phone. */
  function offer() {
    const c = card();
    if (!c) return null;
    const at = Number(c.dataset.at) || 0;
    const time = c.dataset.time === '1', ready = c.dataset.ready === '1';
    // Only a business given notifications offers them (D91); the calendar is always there.
    const alerts = c.dataset.alerts === '1';
    return { c, at, time, ready, notify: alerts && (time || ready) && (canNotify || mustInstall), on: alerts && canNotify && Notification.permission === 'granted' && localStorage.getItem(alertsKey) === '1' };
  }

  function show() {
    const o = offer();
    if (!o) return;
    const added = JSON.parse(localStorage.getItem(reminderKey) ?? 'null') as Added | null;
    const moved = !!added && added.at !== o.at;
    const [title, text, button] = o.time
      ? moved
        ? ['Your time has changed', added.before ? 'Add it to your calendar again.' : 'Add it again, and delete the old one.', 'Add again']
        : added
          ? ['Reminder', added.before ? `For your calendar, ${added.before} minutes before.` : 'Opened in Google Calendar.', 'Change']
          : ['Want a reminder?', o.notify ? 'In your calendar, or as a notification.' : 'Add this to your calendar, with an alert.', 'Remind me']
      : ['Want to know when it’s ready?', 'Get a notification on this phone.', 'Notify me'];
    // Notifications say when the time changes by themselves, so they come first here.
    const alerts = o.on && !moved;
    words.say(part(o.c, 'title'), alerts ? 'Notifications are on' : title!);
    words.say(part(o.c, 'text'), alerts ? (o.time ? 'We’ll tell you when to collect, and if anything changes.' : 'We’ll tell you the moment it’s ready.') : text!);
    words.say(part(o.c, 'open'), alerts ? 'Change' : button!);
    o.c.hidden = !o.time && !o.notify;
  }

  const coming = (at: number, before: string | undefined) => at - Number(before) * 60_000 > Date.now();

  function openCalendar(o: NonNullable<ReturnType<typeof offer>>) {
    for (const a of calendar.querySelectorAll<HTMLAnchorElement>('[data-before]')) {
      const to = new URL(a.href);
      to.searchParams.set('lang', words.lang);
      a.href = to.href;
      a.hidden = !coming(o.at, a.dataset.before);
    }
    // Straight to Google's own address, or Android opens the website instead of the app.
    const google = calendar.querySelector<HTMLAnchorElement>('[data-google-link]')!;
    google.href = googleCalendarLink({ ...reminderText(JSON.parse(o.c.dataset.facts!) as ReminderFacts, words.tr), url: location.origin + location.pathname });
    // Only an iPhone or iPad opens a calendar file itself; anywhere else it's a download, so Google Calendar comes first.
    showFile(iPhone);
    calendar.showModal();
  }
  function showFile(file: boolean) {
    part(calendar, 'google').hidden = file;
    part(calendar, 'minutes').hidden = !file;
    part(calendar, 'download').hidden = iPhone;
  }

  function openPush(o: NonNullable<ReturnType<typeof offer>>) {
    problem('');
    part(push, 'install').hidden = !mustInstall;
    part(push, 'when').hidden = mustInstall || !o.time;
    part(push, 'allow').hidden = mustInstall || o.time;
    part(push, 'off').hidden = !o.on;
    for (const b of push.querySelectorAll<HTMLElement>('[data-push-before]')) b.hidden = !coming(o.at, b.dataset.pushBefore);
    push.showModal();
  }
  function problem(text: string) {
    const el = part(push, 'problem');
    el.hidden = !text;
    if (text) words.say(el, text);
  }

  async function turnOn(before: number | null) {
    // Asked before anything else: an iPhone only allows it straight after a tap.
    if ((await Notification.requestPermission()) !== 'granted') return problem('Notifications are blocked. Allow them for this page in your phone’s settings, then try again.');
    try {
      await navigator.serviceWorker.register('/order/sw.js', { scope: '/order' });
      const { pushManager } = await navigator.serviceWorker.ready;
      const { data: key, error: noKey } = await actions.phoneAlertKey({});
      if (noKey) throw noKey;
      const options = { userVisibleOnly: true, applicationServerKey: unb64url(key) };
      const sub = await pushManager.subscribe(options).catch(async () => {
        // Allowed once with other keys: start again.
        await (await pushManager.getSubscription())?.unsubscribe();
        return pushManager.subscribe(options);
      });
      const { endpoint, keys } = sub.toJSON();
      const { error } = await actions.phoneAlerts({ orderId, endpoint: endpoint!, p256dh: keys!.p256dh!, auth: keys!.auth!, lang: words.lang, before });
      if (error) return problem(error.message);
      localStorage.setItem(alertsKey, '1');
      push.close();
      show();
    } catch {
      problem('That didn’t work. Please try again, or ask at the hatch.');
    }
  }
  async function turnOff() {
    const sub = await (await navigator.serviceWorker.getRegistration('/order'))?.pushManager.getSubscription();
    if (sub) {
      const { error } = await actions.phoneAlertsOff({ orderId, endpoint: sub.endpoint });
      if (error) return problem('That didn’t work. Please try again, or ask at the hatch.');
    }
    localStorage.removeItem(alertsKey);
    push.close();
    show();
  }

  let busy = false;
  async function once(work: () => Promise<void>) {
    if (busy) return;
    busy = true;
    await work().finally(() => (busy = false));
  }

  document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const on = (name: string) => t.closest<HTMLElement>(`[data-${name}]`);
    for (const s of [choose, calendar, push]) if (t === s || (s.contains(t) && on('shut'))) s.close();
    const o = offer();
    if (!o) return;
    if (on('open')) {
      if (o.time && o.notify) choose.showModal();
      else if (o.time) openCalendar(o);
      else openPush(o);
    }
    if (on('choose-calendar')) choose.close(), openCalendar(o);
    if (on('choose-push')) choose.close(), openPush(o);
    if (on('file')) showFile(true);
    const before = on('google-link') ? 0 : on('before') ? Number(on('before')!.dataset.before) : null;
    if (before !== null) {
      localStorage.setItem(reminderKey, JSON.stringify({ at: o.at, before } satisfies Added));
      show();
      calendar.close();
    }
    const minutes = on('push-before')?.dataset.pushBefore;
    if (minutes || on('allow')) void once(() => turnOn(minutes ? Number(minutes) : null));
    if (on('off')) void once(turnOff);
  });

  show();
  // Just added to an iPhone's Home Screen: that's what for, so ask straight away.
  const o = offer();
  if (o?.notify && onHomeScreen && new URLSearchParams(location.search).get('from') === 'home' && canNotify && Notification.permission === 'default') openPush(o);
  return { show };
}
