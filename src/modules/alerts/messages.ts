/** What each notification says, in English for `tr` to translate (#59). Pure. */
export type AlertKind = 'time' | 'moved' | 'ready';

export interface AlertFacts {
  orderId: string;
  number: string;
  /** "18:10 – 18:25", as the owner shows times; empty without a collection time. */
  time: string;
  place: string;
  /** "Pay £8.50 at the window", or empty when paid. */
  pay: string;
}
export interface AlertMessage {
  title: string;
  body: string;
  /** The order's page. */
  url: string;
}

export function alertMessage(kind: AlertKind, f: AlertFacts, tr: (english: string) => string): AlertMessage {
  const title = { time: 'Time to collect your order', moved: 'Your collection time has changed', ready: `Order ${f.number} is ready` }[kind];
  const parts = kind === 'ready' ? [tr('Come to the window.'), f.pay && tr(f.pay)] : [tr(`Collect ${f.time}`), f.place];
  return { title: tr(title), body: parts.filter(Boolean).join(kind === 'ready' ? ' ' : ' · '), url: `/order/${f.orderId}` };
}
