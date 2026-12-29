import { z } from 'astro/zod';
import { defineGroup } from './resolve';
import { FILL_WAYS } from '../slots/plan';
import { FRAMING_IDS, LOOK_IDS } from '../ai/photos/looks';
import { DEFAULT_PERMISSIONS, PERMISSION_KEYS, type Permission } from '../staff/permissions';

/**
 * Every settings group, from `docs/design.md` §9 (most fields come from the legacy kiosk, KDS, payment and
 * printer plugins). Live state, such as whether ordering is open or paused, is not a setting: it lives on the
 * trading session.
 */

const text = (max: number, fallback: string) => z.string().trim().max(max).default(fallback);
const seconds = (max: number, fallback: number) => z.number().int().min(0).max(max).default(fallback);

export const businessSettings = defineGroup({
  id: 'business',
  label: 'Business',
  scopes: ['account'],
  schema: z.object({
    /** Orders before this local time belong to the previous business day (late-night trading). */
    dayStartsAt: z.string().regex(/^\d{2}:\d{2}$/).default('04:00'),
  }),
});

export const orderingSettings = defineGroup({
  id: 'ordering',
  label: 'Ordering',
  scopes: ['account', 'location'],
  schema: z.object({
    /** The Busy switch on the KDS and Today (D54): `busy` overrides the badge. Other values mean off. */
    busyStatus: z.enum(['quiet', 'normal', 'busy']).default('normal'),
    /** The Busy switch's headline; blank for "We’re busier than usual." */
    busyMessage: text(120, ''),
    pauseMinutes: z.number().int().min(1).max(120).default(10),
    pauseMessage: text(160, 'Please wait whilst we catch up with orders'),
    closedMessage: text(160, 'Sorry, we are not taking orders right now'),
    /** The kiosk's busy badge (#16, D59): when it shows, and whether with the waiting time. */
    showBusy: z.enum(['always', 'steady', 'busyOnly', 'never']).default('never'),
    showWait: z.boolean().default(true),
    /** Where the estimate's two numbers come from: the staff's, below, or learned from recent orders. */
    waitFrom: z.enum(['staff', 'learned']).default('staff'),
    waitBaseMinutes: z.number().int().min(1).max(60).default(5),
    waitPerOrderMinutes: z.number().min(0).max(10).multipleOf(0.5).default(1),
    /** Quiet below this estimate, busy from that one, normal between. */
    quietBelowMinutes: z.number().int().min(1).max(120).default(10),
    busyFromMinutes: z.number().int().min(1).max(120).default(20),
    quietHeadline: text(60, 'We’re quiet!'),
    normalHeadline: text(60, 'Steady at the moment.'),
    busyHeadline: text(60, 'We’re busy!'),
    /** Menu shown here; null = the brand's default menu. */
    menuId: z.string().nullable().default(null),
  }),
});

export const kioskSettings = defineGroup({
  id: 'kiosk',
  label: 'Kiosk',
  scopes: ['account', 'device'],
  schema: z.object({
    splash: z.boolean().default(true),
    splashLogo: z.enum(['brand', 'none']).default('brand'),
    splashPreheading: text(60, 'Welcome to'),
    /** Empty = the brand name. */
    splashHeading: text(80, ''),
    splashInstruction: text(80, 'Tap to start your order'),
    /** Minutes without a touch before the kiosk resets; 0 = never. */
    inactivityMinutes: z.number().int().min(0).max(30).default(2),
    inactivityWarningSeconds: seconds(60, 15),
    returnAfterOrderSeconds: seconds(120, 10),
    thankYouHeading: text(80, 'Thank you for your order'),
    thankYouMessage: text(160, 'Your order number will be called when it is ready'),
    showLocation: z.boolean().default(false),
    askCustomerName: z.boolean().default(false),
    quickAdd: z.boolean().default(true),
    /** Light or dark kiosk; auto switches to night between the two times (Europe/London). */
    theme: z.enum(['day', 'night', 'auto']).default('day'),
    nightFrom: z.string().regex(/^\d{2}:\d{2}$/).default('18:00'),
    dayFrom: z.string().regex(/^\d{2}:\d{2}$/).default('06:00'),
    /** Languages customers can switch to, besides English (the "languages" feature, #18). */
    offerPolish: z.boolean().default(false),
    offerSpanish: z.boolean().default(false),
    offerFrench: z.boolean().default(false),
  }),
});

export const kdsSettings = defineGroup({
  id: 'kds',
  label: 'Kitchen display',
  scopes: ['account', 'device'],
  schema: z.object({
    sounds: z.boolean().default(true),
    showPrices: z.boolean().default(false),
    /** What the tabs along the top filter by: order type (kiosk, click & collect) or order status. */
    tabs: z.enum(['channel', 'status']).default('channel'),
    /** Compact tickets (A3 density) by default; staff can still switch on the screen. */
    compactTickets: z.boolean().default(false),
    /** Seconds a closed order stays visible before dropping off. */
    hideClosedAfterSeconds: seconds(3600, 60),
    autoPrint: z.boolean().default(true),
    /** Dark or light screen (D47); auto follows the kiosk's night times. Each screen can still switch. */
    theme: z.enum(['night', 'day', 'auto']).default('night'),
    /** Minutes after which a ticket turns red. */
    lateAfterMinutes: z.number().int().min(1).max(120).default(10),
    /** Minutes a ready order stays a full ticket before moving to the Ready strip. */
  }),
});

export const paymentSettings = defineGroup({
  id: 'payments',
  label: 'Payments',
  scopes: ['account', 'location'],
  schema: z.object({
    /** Live or test (D34, D44): test mode uses the card provider's test account, nobody is charged. Business-wide. */
    mode: z.enum(['live', 'test']).default('live'),
    /** Pay at the window (#1): when a kiosk's card machine can't take card, customers pay by card at the window. */
    windowCard: z.boolean().default(true),
    /** The connected card provider card payments use (D49), chosen under Card providers; blank: the first connected. */
    cardProvider: z.string().max(40).default(''),
    terminalTipping: z.boolean().default(false),
    terminalReceiptPrompt: z.boolean().default(false),
    /** Take cash: customers pay at the window (docs/structure.md). The one cash switch. */
    cashAccepted: z.boolean().default(false),
  }),
});

export const printingSettings = defineGroup({
  id: 'printing',
  label: 'Printing',
  scopes: ['account', 'device'],
  schema: z.object({
    copies: z.number().int().min(1).max(5).default(1),
    headerTitle: text(30, 'ORDER'),
    logoTop: z.boolean().default(false),
    logoBottom: z.boolean().default(false),
    buzzerStart: z.number().int().min(0).max(5).default(0),
    buzzerEnd: z.number().int().min(0).max(5).default(0),
    printSku: z.boolean().default(false),
    printNotes: z.boolean().default(true),
    /** Open the cash drawer (on the printer's drawer port) when a cash order's receipt prints. */
    openCashDrawer: z.boolean().default(false),
  }),
});

export const stockSettings = defineGroup({
  id: 'stock',
  label: 'Stock',
  scopes: ['account'],
  schema: z.object({
    clearSoldOutAtClose: z.boolean().default(true),
    lowStockOnKds: z.boolean().default(true),
  }),
});

/** One role's choices: every permission, defaulting to Hatch's. */
const rolePermissions = (role: 'manager' | 'staff') =>
  z
    .object(Object.fromEntries(PERMISSION_KEYS.map((p) => [p, z.boolean().default(DEFAULT_PERMISSIONS[role][p])])) as Record<Permission, z.ZodDefault<z.ZodBoolean>>)
    .default(DEFAULT_PERMISSIONS[role]);

/**
 * Staff and access (D43): what managers and staff can do in the admin, and what the kitchen display may do. Edited on
 * its own page (Settings, Staff and access), owners only.
 */
export const accessSettings = defineGroup({
  id: 'access',
  label: 'Staff and access',
  scopes: ['account'],
  schema: z.object({
    manager: rolePermissions('manager'),
    staff: rolePermissions('staff'),
    /** What the KDS may do with orders. */
    kdsCancel: z.boolean().default(true),
    kdsRefund: z.boolean().default(true),
    kdsComp: z.boolean().default(true),
    /** A refund on the KDS asks for an owner's or manager's PIN, and records who approved it. */
    kdsRefundPin: z.boolean().default(false),
    /** Hash of the optional screen PIN that unlocks the KDS; null when there is none. */
    kdsPinHash: z.string().nullable().default(null),
  }),
});

/** Phone ordering (#29): customers scan the QR poster and order on their own phone, then pay at the window. */
export const phoneSettings = defineGroup({
  id: 'phone',
  label: 'Phone ordering',
  scopes: ['account'],
  schema: z.object({
    /** Off until the owner switches it on: the QR poster's address says "not taking phone orders" until then. */
    enabled: z.boolean().default(false),
    posterHeading: text(60, 'Order on your phone'),
    posterNote: text(120, 'Scan, order, then pay at the window. We’ll call your name.'),
    /** Limits on one phone order (#47): a bigger order is asked to come to the hatch. */
    maxItems: z.number().int().min(1).max(200).default(20),
    maxOrderPence: z.number().int().min(100).max(100_000).default(15_000),
    /** A notification when their order reaches a status marked "Ready to collect" (#59). */
    offerReady: z.boolean().default(true),
  }),
});

/**
 * Order time slots (#58, D85, `docs/time-slots.md`): phone customers choose when to collect. Lengths and times are choices,
 * so they're stored as text; `rulesFrom` in `modules/slots/settings.ts` turns them into numbers.
 */
export const slotSettings = defineGroup({
  id: 'slots',
  label: 'Time slots',
  scopes: ['account'],
  schema: z.object({
    enabled: z.boolean().default(false),
    lengthMinutes: z.enum(['5', '10', '15', '20', '30', '60']).default('15'),
    /** The soonest a new order can be ready; `slot` = one slot. */
    notice: z.enum(['slot', '10', '15', '20', '30', '45', '60']).default('slot'),
    showAs: z.enum(['window', 'time']).default('window'),
    showLow: z.boolean().default(true),
    cancelUntil: z.enum(['start', '30', '60', '120', 'never']).default('start'),
    /** How many days ahead customers can order; 0 = today only. */
    daysAhead: z.enum(['0', '1', '7', '14']).default('0'),
    /** Ask for a phone number on an order for a later day. */
    askPhone: z.boolean().default(true),
    /** Staff's switch on the kitchen display and Upcoming, not a setting: no new orders for later days. */
    laterStopped: z.boolean().default(false),
    /** "Add this to your calendar" on the customer's order page (#59). */
    offerReminder: z.boolean().default(true),
    fill: z.enum(FILL_WAYS).default('share'),
    /** Portions a slot takes, or orders when `fill` is `orders`. */
    limit: z.number().int().min(1).max(500).default(8),
    maxSlots: z.enum(['2', '3', '4']).default('2'),
    countKiosk: z.boolean().default(true),
  }),
});

/** The menu's look (#15, D81): what every enhanced photo is made to look like. Chosen on "Menu photos", not in Settings. */
export const photoSettings = defineGroup({
  id: 'photos',
  label: 'Menu photos',
  scopes: ['account'],
  schema: z.object({
    // One saved before it was taken away falls back.
    look: z.enum(LOOK_IDS).default('white-table').catch('white-table'),
    framing: z.enum(FRAMING_IDS).default('centre').catch('centre'),
  }),
});

export const SETTINGS_GROUPS = [
  photoSettings,
  businessSettings,
  orderingSettings,
  kioskSettings,
  kdsSettings,
  paymentSettings,
  printingSettings,
  stockSettings,
  accessSettings,
  phoneSettings,
  slotSettings,
] as const;
