import type { FeatureId } from '~/modules/features/catalogue';
import { allows, type Need } from '../staff/permissions';
import type { SettingsGroup } from './resolve';
import { businessSettings, kdsSettings, kioskSettings, orderingSettings, paymentSettings, phoneSettings, printingSettings, slotSettings, stockSettings } from './groups';

/**
 * The Settings page's sections (docs/structure.md): what each shows, in what order, and who may change it. Settings
 * are still stored by group; a section shows chosen fields from one or more groups under headings, so every
 * setting has exactly one home on screen. Sections with their own page (`custom`) render their own content.
 */

export type SectionAccess = 'owner' | 'manager';

export interface SectionPart {
  group: SettingsGroup;
  heading?: string;
  keys: string[];
  /** Shown and saved only when the business has this optional feature (D58). */
  feature?: FeatureId;
}

/** The parts a business sees: those of optional features it hasn't got are left out. */
export const partsWith = (parts: SectionPart[], has: Set<FeatureId>) => parts.filter((p) => !p.feature || has.has(p.feature));

export interface Section {
  id: string;
  label: string;
  description: string;
  access: SectionAccess;
  parts: SectionPart[];
  /** Rendered by its own page in `src/pages/admin/settings/` rather than the generic form. */
  custom?: boolean;
  /** Shown only when the business has all of these optional features (D58). */
  features?: FeatureId[];
}

export const SECTIONS: Section[] = [
  {
    id: 'business',
    label: 'Business details',
    description: 'Your logo, name and receipt details, and when your business day starts.',
    access: 'owner',
    custom: true,
    parts: [{ group: businessSettings, heading: 'Business day', keys: ['dayStartsAt'] }],
  },
  { id: 'hours', label: 'Opening hours', description: 'Your usual week, and days you’re closed.', access: 'owner', custom: true, parts: [] },
  { id: 'locations', label: 'Locations', description: 'The places you trade. When you’re at each one is in Opening hours.', access: 'owner', custom: true, parts: [] },
  {
    id: 'payments',
    label: 'Payments',
    description: 'Your card providers, live or test mode, cash, and what the card machine asks customers.',
    access: 'owner',
    custom: true,
    parts: [
      { group: paymentSettings, heading: 'Mode', keys: ['mode'] },
      { group: paymentSettings, heading: 'Paying at the window', keys: ['cashAccepted', 'windowCard'] },
      { group: paymentSettings, heading: 'Card machine', keys: ['terminalTipping', 'terminalReceiptPrompt'] },
    ],
  },
  {
    id: 'kiosk',
    label: 'Kiosk',
    description: 'What customers see on the kiosk: the welcome screen, messages, and what they are asked.',
    access: 'manager',
    parts: [
      { group: kioskSettings, heading: 'Welcome screen', keys: ['splash', 'splashLogo', 'splashPreheading', 'splashHeading', 'splashInstruction'] },
      { group: orderingSettings, heading: 'How busy you are', keys: ['showBusy', 'showWait', 'quietBelowMinutes', 'busyFromMinutes', 'quietHeadline', 'normalHeadline', 'busyHeadline'] },
      { group: orderingSettings, heading: 'Waiting time', keys: ['waitFrom', 'waitBaseMinutes', 'waitPerOrderMinutes'] },
      { group: kioskSettings, heading: 'Day or night', keys: ['theme', 'nightFrom', 'dayFrom'] },
      { group: kioskSettings, heading: 'Ordering', keys: ['askCustomerName', 'showLocation', 'quickAdd'] },
      { group: kioskSettings, heading: 'Languages', keys: ['offerPolish', 'offerSpanish', 'offerFrench'], feature: 'languages' },
      { group: kioskSettings, heading: 'After ordering', keys: ['thankYouHeading', 'thankYouMessage', 'returnAfterOrderSeconds'] },
      { group: kioskSettings, heading: 'If nobody touches the screen', keys: ['inactivityMinutes', 'inactivityWarningSeconds'] },
    ],
  },
  {
    id: 'kitchen-display',
    label: 'Kitchen display',
    description: 'How orders appear in the kitchen. Each screen can still switch sound, prices and compact tickets for itself.',
    access: 'manager',
    parts: [
      { group: kdsSettings, heading: 'Screen', keys: ['theme', 'sounds', 'showPrices', 'tabs', 'compactTickets'] },
      { group: kdsSettings, heading: 'Orders on the board', keys: ['lateAfterMinutes'] },
      { group: kdsSettings, heading: 'Finished orders', keys: ['hideClosedAfterSeconds'] },
    ],
  },
  {
    id: 'pausing',
    label: 'Pausing and closing',
    description: 'What customers see on the kiosk and their phones when you stop taking orders for a while.',
    access: 'manager',
    parts: [
      { group: orderingSettings, heading: 'When you pause', keys: ['pauseMinutes', 'pauseMessage'] },
      { group: orderingSettings, heading: 'When you’re closed', keys: ['closedMessage'] },
    ],
  },
  {
    id: 'phone',
    label: 'Phone ordering',
    description: 'Customers scan a QR code to order on their own phone, then pay at the window.',
    access: 'manager',
    features: ['phone'],
    parts: [
      { group: phoneSettings, heading: 'Phone ordering', keys: ['enabled', 'posterHeading', 'posterNote'] },
      { group: phoneSettings, heading: 'Biggest phone order', keys: ['maxItems', 'maxOrderPence'] },
      { group: phoneSettings, heading: 'Notifications', keys: ['offerReady'], feature: 'notifications' },
    ],
  },
  {
    id: 'time-slots',
    label: 'Time slots',
    description: 'An extra for phone ordering: customers choose when to collect, and each time takes only as much as your kitchen can make.',
    access: 'manager',
    features: ['phone', 'slots'],
    parts: [
      { group: slotSettings, heading: 'Time slots', keys: ['enabled', 'lengthMinutes', 'notice', 'showAs', 'showLow', 'daysAhead', 'askPhone', 'cancelUntil', 'offerReminder'] },
      { group: slotSettings, heading: 'Kitchen capacity', keys: ['fill', 'limit', 'maxSlots', 'countKiosk'] },
    ],
  },
  {
    id: 'printing',
    label: 'Receipts and printing',
    description: 'What prints, when, and how receipts look.',
    access: 'manager',
    parts: [
      { group: kdsSettings, heading: 'When to print', keys: ['autoPrint'] },
      { group: printingSettings, heading: 'Receipt layout', keys: ['headerTitle', 'logoTop', 'logoBottom', 'printNotes', 'printSku'] },
      { group: printingSettings, heading: 'Copies, beeps and cash drawer', keys: ['copies', 'buzzerStart', 'buzzerEnd', 'openCashDrawer'] },
    ],
  },
  { id: 'statuses', label: 'Order statuses', description: 'The steps an order goes through in the kitchen.', access: 'manager', custom: true, parts: [] },
  { id: 'reasons', label: 'Cancel and refund reasons', description: 'What staff choose from when they cancel or refund an order, give it free or throw stock away.', access: 'manager', custom: true, parts: [] },
  { id: 'vat', label: 'VAT rates', description: 'The VAT rates your items use.', access: 'owner', custom: true, parts: [] },
  { id: 'staff', label: 'Staff and access', description: 'Who can sign in, and what each person can do.', access: 'owner', custom: true, parts: [] },
];

/** Stock's own settings appear on the Stock page, not in Settings. */
export const STOCK_PART: SectionPart = { group: stockSettings, heading: 'Stock settings', keys: ['clearSoldOutAtClose', 'lowStockOnKds'] };
/** Which menu is on sale appears on the Menus page. */
export const MENU_PART: SectionPart = { group: orderingSettings, heading: 'Menu on sale', keys: ['menuId'] };

export function sectionById(id: string): Section | undefined {
  return SECTIONS.find((s) => s.id === id);
}

/** What opening a section needs (D43): the owner's own sections, or "Change settings" for the rest. */
export const sectionNeed = (s: Section): Need => (s.access === 'owner' ? 'owner' : 'settings');

/** The settings a form saves, and what saving them needs: a Settings section, or the Stock or Menus page's own. */
export function formParts(id: string): { parts: SectionPart[]; need: Need } | null {
  if (id === 'stock') return { parts: [STOCK_PART], need: 'stock' };
  if (id === 'menu') return { parts: [MENU_PART], need: 'menu' };
  const s = sectionById(id);
  return s ? { parts: s.parts, need: sectionNeed(s) } : null;
}

type Person = Parameters<typeof allows>[0];

export function canOpen(user: Person, section: Section): boolean {
  return allows(user, sectionNeed(section));
}

export function sectionsFor(user: Person): Section[] {
  return SECTIONS.filter((s) => canOpen(user, s));
}

/** The sections a business has: those of optional features it hasn't got are left out (D58). */
export const sectionsWith = (sections: Section[], has: Set<FeatureId>) => sections.filter((s) => (s.features ?? []).every((f) => has.has(f)));

/** Label and one line of help for every setting, in plain words (docs/structure.md). Keyed `group.key`. */
export const FIELD_TEXT: Record<string, { label: string; help?: string }> = {
  'business.dayStartsAt': { label: 'Business day starts at', help: 'Orders before this time count towards the previous day, for late-night trading. 24-hour time, e.g. 04:00.' },

  'payments.mode': { label: 'Live or test mode', help: 'Test mode uses your card provider’s test account: nobody is charged. Use it for training and demos.' },
  'payments.cashAccepted': { label: 'Take cash', help: 'Kiosks offer "Pay at the window". The order goes to the kitchen straight away, marked due, and staff tap Cash once paid.' },
  'payments.windowCard': { label: 'Take cards at the window when a card machine is down', help: 'When a kiosk’s card machine can’t take card (none assigned, disabled or offline), the kiosk offers "Pay at the window" and staff take the card on a phone or another machine, then tap Card on the order.' },
  'payments.terminalTipping': { label: 'Ask for a tip on the card machine', help: 'The card machine offers tip amounts before the customer pays.' },
  'payments.terminalReceiptPrompt': { label: 'Offer a receipt on the card machine', help: 'The card machine asks if the customer wants an email or text receipt from your card provider.' },

  'kiosk.splash': { label: 'Show a welcome screen', help: 'Shown when nobody is ordering. Customers tap it to start.' },
  'kiosk.splashLogo': { label: 'Logo', help: 'Your logo is in Business details. Until you add one, customers see your initials.' },
  'kiosk.splashPreheading': { label: 'Small heading', help: 'Above the big heading, e.g. "Welcome to".' },
  'kiosk.splashHeading': { label: 'Big heading', help: 'Leave blank to use your business name.' },
  'kiosk.splashInstruction': { label: 'Instruction', help: 'e.g. "Tap to start your order".' },
  'ordering.showBusy': { label: 'Show how busy you are', help: 'A badge on the kiosk, and on the phone page if you take phone orders: green when quiet, amber when steady, red when busy, worked out from the orders waiting.' },
  'ordering.showWait': { label: 'Include the waiting time', help: 'e.g. "You should have your order in about 10–15 minutes", and "Ready in…" with the order number.' },
  'ordering.quietBelowMinutes': { label: 'Quiet when the wait is under (minutes)' },
  'ordering.busyFromMinutes': { label: 'Busy when the wait is (minutes) or more' },
  'ordering.quietHeadline': { label: 'Headline when quiet' },
  'ordering.normalHeadline': { label: 'Headline when steady' },
  'ordering.busyHeadline': { label: 'Headline when busy' },
  'ordering.pauseMinutes': { label: 'Pause for (minutes)', help: 'How long Pause stops new orders. On Today you can also choose another length each time.' },
  'ordering.pauseMessage': { label: 'Message while paused', help: 'e.g. “Please wait whilst we catch up with orders”.' },
  'ordering.closedMessage': { label: 'Message while closed', help: 'e.g. “Sorry, we are not taking orders right now”.' },
  'ordering.waitFrom': { label: 'Work out the wait from', help: 'Either way it counts the orders waiting right now. Working it out from recent orders needs a few weeks of orders; until then the times below are used.' },
  'ordering.waitBaseMinutes': { label: 'Minutes for an order when nothing is waiting' },
  'ordering.waitPerOrderMinutes': { label: 'Extra minutes for each order waiting', help: 'Halves are fine, e.g. 1.5.' },
  'kiosk.theme': { label: 'Colours', help: 'Night is darker and easier on the eyes after dark. Customers can still switch with the sun and moon on the kiosk.' },
  'kiosk.nightFrom': { label: 'Night starts at', help: 'Automatic only. 24-hour time, e.g. 18:00.' },
  'kiosk.dayFrom': { label: 'Day starts at', help: 'Automatic only. 24-hour time, e.g. 06:00.' },
  'kds.theme': { label: 'Colours', help: 'Night is dark, day is light. Automatic switches at the kiosk night times (Settings → Kiosk).' },
  'kds.lateAfterMinutes': { label: 'An order is late after (minutes)', help: 'Late tickets turn red.' },
  'phone.enabled': { label: 'Take orders on phones', help: 'Customers who scan your QR code can order. Off: the page says you’re not taking phone orders. Pausing or closing stops phone orders too.' },
  'phone.offerReady': { label: 'Offer an order ready notification', help: 'Sent when their order reaches a status marked “Ready to collect” on Order statuses. Customers aren’t offered it until you’ve marked one.' },
  'phone.posterHeading': { label: 'Poster heading', help: 'The big words above the QR code.' },
  'phone.posterNote': { label: 'Poster note', help: 'One line under the QR code.' },
  'phone.maxItems': { label: 'Maximum items per order', help: 'A bigger order is asked to order at the hatch.' },
  'phone.maxOrderPence': { label: 'Maximum order value', help: 'Orders are paid at the window, so this limits what one person can order without paying.' },
  'slots.enabled': { label: 'Enable time slot ordering', help: 'Customers choose when to collect. Off: phone orders go straight to the kitchen.' },
  'slots.lengthMinutes': { label: 'Slot length', help: 'How far apart the times are.' },
  'slots.notice': { label: 'Minimum notice', help: 'The soonest a new order can be ready.' },
  'slots.showAs': { label: 'Show times as', help: 'What customers see everywhere.' },
  'slots.showLow': { label: 'Show when times are running low', help: 'On the menu: “Only 5 collection times left this evening”.' },
  'slots.daysAhead': { label: 'How far ahead customers can order', help: 'From your opening hours, even while you’re closed. They pay when they collect.' },
  'slots.askPhone': { label: 'Ask for a phone number', help: 'Only on orders for a later day, so you can tell them if you can’t make it. Deleted after 30 days, with their name.' },
  'slots.cancelUntil': { label: 'Customers can cancel until', help: 'Never once the kitchen has started.' },
  'slots.offerReminder': { label: 'Offer a collection reminder', help: 'On their order page, before it’s time to collect.' },
  'slots.fill': { label: 'How slots fill' },
  'slots.limit': { label: 'Portions per slot', help: 'How many dishes you can finish in one slot.' },
  'slots.maxSlots': { label: 'Maximum slots per order', help: 'A big order that doesn’t fit its slot also uses the ones before.' },
  'slots.countKiosk': { label: 'Count kiosk orders', help: 'So walk-ups and collections don’t overload you together. A kiosk order is never refused.' },
  'kiosk.askCustomerName': { label: 'Ask for the customer\'s name', help: 'Shown on the kitchen display and receipt so you can call it out.' },
  'kiosk.showLocation': { label: 'Show where you are trading', help: 'e.g. "Today at Market Square" on the kiosk.' },
  'kiosk.quickAdd': { label: 'One tap to add simple items', help: 'Items with one size and no extras to choose (drinks, sauces) get a + that adds them straight to the basket.' },
  'kiosk.thankYouHeading': { label: 'Heading', help: 'Shown with the order number after paying.' },
  'kiosk.thankYouMessage': { label: 'Message' },
  'kiosk.returnAfterOrderSeconds': { label: 'Back to the welcome screen after (seconds)' },
  'kiosk.inactivityMinutes': { label: 'Ask "Still ordering?" after (minutes)', help: '0 to never ask.' },
  'kiosk.inactivityWarningSeconds': { label: 'Then start again after (seconds)', help: 'The basket is cleared if nobody answers.' },

  'kds.sounds': { label: 'Sound for new orders' },
  'kds.showPrices': { label: 'Show prices on tickets' },
  'kds.tabs': { label: 'Tabs along the top', help: 'Group orders by type (kiosk, online) or by order status.' },
  'kds.compactTickets': { label: 'Compact tickets', help: 'Smaller tickets, so more fit on screen.' },
  'kds.hideClosedAfterSeconds': { label: 'Keep finished orders on screen for (seconds)', help: 'Older orders are always in Recent orders on the kitchen display.' },
  'kds.autoPrint': { label: 'Print new orders automatically', help: 'Also switchable from the kitchen display menu.' },

  'printing.headerTitle': { label: 'Heading before the order number', help: 'e.g. "ORDER" prints "ORDER 42".' },
  'printing.logoTop': { label: 'Logo at the top', help: 'Your logo is in Business details.' },
  'printing.logoBottom': { label: 'Logo at the bottom' },
  'printing.printNotes': { label: 'Print order notes' },
  'printing.printSku': { label: 'Print item codes (SKUs)' },
  'printing.copies': { label: 'Copies of each receipt' },
  'printing.buzzerStart': { label: 'Beeps when a receipt starts', help: 'Needs a buzzer fitted to the printer. 0 for none.' },
  'printing.buzzerEnd': { label: 'Beeps when a receipt is cut' },
  'printing.openCashDrawer': { label: 'Open the cash drawer for cash orders', help: 'Needs a cash drawer plugged into the printer.' },

  'kiosk.offerPolish': { label: 'Polski (Polish)', help: 'Customers can switch the kiosk to this language, and the phone page if you take phone orders. The kiosk goes back to English for the next customer. Dishes show your translations where you’ve added them.' },
  'kiosk.offerSpanish': { label: 'Español (Spanish)' },
  'kiosk.offerFrench': { label: 'Français (French)' },
  'stock.clearSoldOutAtClose': { label: 'Clear sold-out items when you close', help: 'Items marked sold out come back for the next shift.' },
  'stock.lowStockOnKds': { label: 'Warn the kitchen when stock runs low' },
  'ordering.menuId': { label: 'Menu on sale' },
};
