import type { Role } from '~/db/schema';
import type { SettingsGroup } from './resolve';
import { businessSettings, kdsSettings, kioskSettings, orderingSettings, paymentSettings, printingSettings, stockSettings } from './groups';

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
}

export interface Section {
  id: string;
  label: string;
  description: string;
  access: SectionAccess;
  parts: SectionPart[];
  /** Rendered by its own page in `src/pages/admin/settings/` rather than the generic form. */
  custom?: boolean;
}

export const SECTIONS: Section[] = [
  {
    id: 'business',
    label: 'Business details',
    description: 'Your business as it appears on receipts, and when your business day starts.',
    access: 'owner',
    custom: true,
    parts: [{ group: businessSettings, heading: 'Business day', keys: ['dayStartsAt'] }],
  },
  { id: 'locations', label: 'Locations', description: 'Where you trade. Reports show takings per location.', access: 'owner', custom: true, parts: [] },
  {
    id: 'payments',
    label: 'Payments',
    description: 'Your Square account, live or test mode, cash, and what the card machine asks customers.',
    access: 'owner',
    custom: true,
    parts: [
      { group: paymentSettings, heading: 'Mode', keys: ['squareMode'] },
      { group: paymentSettings, heading: 'Cash', keys: ['cashAccepted'] },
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
      { group: orderingSettings, heading: 'When you are busy, paused or closed', keys: ['busyStatus', 'busyMessage', 'pauseMinutes', 'pauseMessage', 'closedMessage'] },
      { group: kioskSettings, heading: 'Ordering', keys: ['askCustomerName', 'showLocation', 'quickAdd'] },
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
      { group: kdsSettings, heading: 'Screen', keys: ['sounds', 'showPrices', 'tabs', 'compactTickets'] },
      { group: kdsSettings, heading: 'Finished orders', keys: ['hideClosedAfterSeconds'] },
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
  { id: 'reasons', label: 'Reasons', description: 'The reasons staff choose when they cancel, refund or give an order free.', access: 'manager', custom: true, parts: [] },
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

/** The settings a form saves: a Settings section, or the Stock or Menus page's own settings. */
export function formParts(id: string): { parts: SectionPart[]; access: SectionAccess } | null {
  if (id === 'stock') return { parts: [STOCK_PART], access: 'manager' };
  if (id === 'menu') return { parts: [MENU_PART], access: 'manager' };
  const s = sectionById(id);
  return s ? { parts: s.parts, access: s.access } : null;
}

export function canOpen(role: Role | null | undefined, section: Section): boolean {
  if (role === 'owner' || role === 'platform') return true;
  return role === 'manager' && section.access === 'manager';
}

export function sectionsFor(role: Role | null | undefined): Section[] {
  return SECTIONS.filter((s) => canOpen(role, s));
}

/** Whether this role may save these fields of a group: they must sit in a section the role can open (or Stock/Menu for managers). */
export function canSave(role: Role | null | undefined, groupId: string, keys: string[]): boolean {
  if (role === 'owner' || role === 'platform') return true;
  if (role !== 'manager') return false;
  const allowed = new Set<string>();
  for (const part of [...SECTIONS.filter((s) => s.access === 'manager').flatMap((s) => s.parts), STOCK_PART, MENU_PART]) {
    if (part.group.id === groupId) part.keys.forEach((k) => allowed.add(k));
  }
  return keys.length > 0 && keys.every((k) => allowed.has(k));
}

/** Label and one line of help for every setting, in plain words (docs/structure.md). Keyed `group.key`. */
export const FIELD_TEXT: Record<string, { label: string; help?: string }> = {
  'business.dayStartsAt': { label: 'Business day starts at', help: 'Orders before this time count towards the previous day, for late-night trading. 24-hour time, e.g. 04:00.' },

  'payments.squareMode': { label: 'Live or test mode', help: 'Test mode uses your Square test account: nobody is charged. Use it for training and demos.' },
  'payments.cashAccepted': { label: 'Take cash', help: 'Kiosks offer "Pay cash at the window". The order goes to the kitchen straight away, marked cash due.' },
  'payments.terminalTipping': { label: 'Ask for a tip on the card machine', help: 'The card machine offers tip amounts before the customer pays.' },
  'payments.terminalReceiptPrompt': { label: 'Offer a receipt on the card machine', help: 'The card machine asks if the customer wants an email or text receipt from Square.' },

  'kiosk.splash': { label: 'Show a welcome screen', help: 'Shown when nobody is ordering. Customers tap it to start.' },
  'kiosk.splashLogo': { label: 'Logo', help: 'Your business logo, a different image, or none.' },
  'kiosk.splashPreheading': { label: 'Small heading', help: 'Above the big heading, e.g. "Welcome to".' },
  'kiosk.splashHeading': { label: 'Big heading', help: 'Leave blank to use your business name.' },
  'kiosk.splashInstruction': { label: 'Instruction', help: 'e.g. "Tap to start your order".' },
  'ordering.busyStatus': { label: 'How busy are you?', help: 'Busy shows the message below on the kiosk. You can also change this from the kitchen display.' },
  'ordering.busyMessage': { label: 'Busy message', help: 'Shown on the kiosk when you are busy. Leave blank for "Orders may take a little longer".' },
  'ordering.pauseMinutes': { label: 'Pause for (minutes)', help: 'How long the kitchen display\'s Pause button stops new orders.' },
  'ordering.pauseMessage': { label: 'Message while paused', help: 'Shown on the kiosk while ordering is paused.' },
  'ordering.closedMessage': { label: 'Message while closed', help: 'Shown on the kiosk when ordering is closed.' },
  'kiosk.askCustomerName': { label: 'Ask for the customer\'s name', help: 'Shown on the kitchen display and receipt so you can call it out.' },
  'kiosk.showLocation': { label: 'Show where you are trading', help: 'e.g. "Today at Market Square" on the kiosk.' },
  'kiosk.quickAdd': { label: 'One tap to add simple items', help: 'Items with one size and no required extras go straight into the basket.' },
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
  'printing.logoTop': { label: 'Logo at the top' },
  'printing.logoBottom': { label: 'Logo at the bottom' },
  'printing.printNotes': { label: 'Print order notes' },
  'printing.printSku': { label: 'Print item codes (SKUs)' },
  'printing.copies': { label: 'Copies of each receipt' },
  'printing.buzzerStart': { label: 'Beeps when a receipt starts', help: 'Needs a buzzer fitted to the printer. 0 for none.' },
  'printing.buzzerEnd': { label: 'Beeps when a receipt is cut' },
  'printing.openCashDrawer': { label: 'Open the cash drawer for cash orders', help: 'Needs a cash drawer plugged into the printer.' },

  'stock.clearSoldOutAtClose': { label: 'Clear sold-out items when you close', help: 'Items marked sold out come back for the next shift.' },
  'stock.lowStockOnKds': { label: 'Warn the kitchen when stock runs low' },
  'ordering.menuId': { label: 'Menu on sale' },
};
