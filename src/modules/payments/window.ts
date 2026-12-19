/**
 * Pay at the window (#1): what a kiosk offers and says, from whether its card machine can take card, whether cash is
 * taken, and whether staff take cards at the window when the card machine can't (on a phone or another machine).
 * Pure, so the kiosk page and the checkout action agree.
 */
export interface WindowInput {
  /** The kiosk's card machine (or the development simulator) can take a card now. */
  cardReady: boolean;
  /** Settings → Payments → Take cash. */
  cashAccepted: boolean;
  /** Settings → Payments → Take cards at the window when the card machine is down. */
  windowCard: boolean;
}

export interface WindowOffer {
  /** "Pay by card" on the kiosk's own card machine. */
  card: boolean;
  /** "Pay at the window": the order goes to the kitchen now, pinned as due, and staff record how it was paid. */
  window: boolean;
  /** How the customer pays at the window, for the kiosk's words. */
  windowBy: 'cash' | 'card' | 'either' | null;
  /** The welcome screen's step 2. */
  howPay: string;
  /** Said on the welcome screen and above the menu when the card machine can't take card; else null. */
  note: string | null;
  /** The end of "Show this number at the window and pay £8.50…" on the order-number screen. */
  dueHow: string;
}

export function windowOffer({ cardReady, cashAccepted, windowCard }: WindowInput): WindowOffer {
  // Cards at the window only stand in for a card machine that can't take them; with one working, customers use it.
  const cardAtWindow = windowCard && !cardReady;
  const windowBy = cashAccepted && cardAtWindow ? 'either' : cashAccepted ? 'cash' : cardAtWindow ? 'card' : null;
  const window = windowBy !== null;
  const atWindow = { either: 'at the window, by card or cash', cash: 'cash at the window', card: 'by card at the window' } as const;
  const howPay = cardReady
    ? window
      ? windowBy === 'cash'
        ? 'Pay by card here, or cash at the window'
        : 'Pay by card here, or at the window'
      : 'Pay by card here'
    : windowBy
      ? `Pay ${atWindow[windowBy]}`
      : 'Order at the window';
  const note = cardReady
    ? null
    : windowBy === 'either'
      ? 'The card machine isn’t working right now: pay at the window, by card or cash.'
      : windowBy === 'cash'
        ? 'Cash only right now: please pay at the window.'
        : windowBy === 'card'
          ? 'The card machine isn’t working right now: please pay by card at the window.'
          : "This kiosk can't take payments right now. Please order at the window.";
  const dueHow = windowBy === 'cash' ? ' in cash' : windowBy === 'card' ? ' by card' : '';
  return { card: cardReady, window, windowBy, howPay, note, dueHow };
}
