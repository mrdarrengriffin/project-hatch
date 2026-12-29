/**
 * The optional features (issue #5, D58). Everything is built into core (D55); these are the parts the Console gives to
 * a business, so a business only sees what it uses. Anything not listed here every business has.
 */
export const FEATURES = {
  stock: {
    name: 'Stock tracking',
    description: 'Ingredients, recipes and counts: items sell out by themselves when stock runs out, low-stock warnings on the kitchen display.',
  },
  ai: {
    name: 'AI',
    description: 'AI menu photos. A paid extra; which models it uses is set under AI.',
  },
  phone: {
    name: 'Phone ordering',
    description: 'Customers scan a QR code to order on their own phone, then pay at the window. The owner switches it on and prints the QR poster.',
  },
  slots: {
    name: 'Order time slots',
    description: 'Phone customers choose when to collect, limited by how much food each slot can take. Needs phone ordering.',
  },
  notifications: {
    name: 'Customer notifications',
    description: 'Phone customers can choose to be told when it’s nearly time to collect, if their time changes, and when their order is ready. Not yet tried on real phones. Needs phone ordering.',
  },
  languages: {
    name: 'Languages',
    description: 'Customers can switch the kiosk and the phone page to Polish, Spanish or French; the owner picks which, and types translations of the menu.',
  },
  search: {
    name: 'Admin search',
    description: 'A search box in the admin (and the / key) that finds items, extras, orders, settings and pages, and, for a business with one brand, can mark an item sold out from the results.',
  },
} as const satisfies Record<string, { name: string; description: string }>;

export type FeatureId = keyof typeof FEATURES;
export const FEATURE_IDS = Object.keys(FEATURES) as FeatureId[];
export const isFeatureId = (id: string): id is FeatureId => id in FEATURES;
