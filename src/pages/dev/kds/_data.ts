/** Made-up demo tickets for the KDS concept pages (dev only). */

export interface DemoLine {
  qty: number;
  name: string;
  mods: string[];
  done?: boolean;
  allergens?: string[];
  /** Modifiers grouped under their list's name, as the legacy KDS showed them. */
  groups?: { heading: string; lines: string[] }[];
  pricePence?: number;
}

export interface DemoTicket {
  number: number;
  name: string;
  channel: 'Kiosk' | 'QR' | 'Staff';
  status: 'New' | 'Preparing' | 'Ready to collect';
  statusColour: string;
  minutes: number;
  totalPence: number;
  payment: 'paid' | 'cash_due' | 'comped';
  lines: DemoLine[];
  note?: string;
  /** Time placed, HH:MM. */
  placed?: string;
  /** Collection time for QR / click & collect. */
  collect?: string;
}

export const STATUSES = [
  { name: 'New', colour: '#f59e0b', count: 3 },
  { name: 'Preparing', colour: '#e11d48', count: 3 },
  { name: 'Ready to collect', colour: '#16a34a', count: 2 },
] as const;

export const TICKETS: DemoTicket[] = [
  {
    number: 41,
    placed: '12:23',
    name: 'Sam',
    channel: 'Kiosk',
    status: 'New',
    statusColour: '#f59e0b',
    minutes: 1,
    totalPence: 2150,
    payment: 'cash_due',
    lines: [
      { qty: 1, name: 'Classic Burger (Double)', mods: ['Bacon', 'No onion'], pricePence: 1250, groups: [{ heading: 'Add to your burger', lines: ['Bacon'] }, { heading: 'Remove', lines: ['No onion'] }] },
      { qty: 1, name: 'Fries (Large)', mods: ['Cajun salt'], allergens: ['celery'], pricePence: 450, groups: [{ heading: 'Seasoning', lines: ['Cajun salt'] }] },
      { qty: 2, name: 'Cola', mods: [], pricePence: 300 },
    ],
  },
  {
    number: 40,
    placed: '12:21',
    name: 'Priya',
    channel: 'QR',
    status: 'New',
    statusColour: '#f59e0b',
    minutes: 3,
    totalPence: 1825,
    payment: 'paid',
    lines: [
      { qty: 1, name: 'Crispy Chicken', mods: ['Extra cheese', 'No pickles'], allergens: ['milk'], pricePence: 1000, groups: [{ heading: 'Add to your burger', lines: ['Extra cheese'] }, { heading: 'Remove', lines: ['No pickles'] }] },
      { qty: 1, name: 'Loaded Fries', mods: [], pricePence: 550 },
    ],
    note: 'Collecting at 12:30',
    collect: '12:30',
  },
  {
    number: 39,
    placed: '12:18',
    name: 'Staff meal',
    channel: 'Staff',
    status: 'Preparing',
    statusColour: '#e11d48',
    minutes: 6,
    totalPence: 900,
    payment: 'comped',
    lines: [{ qty: 1, name: 'Halloumi Stack', mods: ['Jalapeños'], pricePence: 925, groups: [{ heading: 'Add to your burger', lines: ['Jalapeños'] }] }],
  },
  {
    number: 38,
    placed: '12:15',
    name: 'Tom',
    channel: 'Kiosk',
    status: 'Preparing',
    statusColour: '#e11d48',
    minutes: 9,
    totalPence: 3200,
    payment: 'paid',
    lines: [
      { qty: 2, name: 'Margherita (12 inch)', mods: ['Stuffed crust', 'Olives'], done: true, allergens: ['gluten', 'milk'], pricePence: 2550, groups: [{ heading: 'Choose your crust', lines: ['Stuffed crust'] }, { heading: 'Extra toppings', lines: ['Olives'] }] },
      { qty: 1, name: 'Pepperoni (10 inch)', mods: ['Fresh chillies'], pricePence: 1000, groups: [{ heading: 'Choose your crust', lines: ['Regular'] }, { heading: 'Extra toppings', lines: ['Fresh chillies'] }] },
      { qty: 1, name: 'Water', mods: [], done: true, pricePence: 100 },
    ],
  },
  {
    number: 37,
    placed: '12:11',
    name: 'Alex',
    channel: 'Kiosk',
    status: 'Preparing',
    statusColour: '#e11d48',
    minutes: 13,
    totalPence: 1100,
    payment: 'paid',
    lines: [{ qty: 1, name: 'Classic Burger (Double)', mods: ['No bun'], done: true }],
  },
  {
    number: 36,
    placed: '12:09',
    name: 'Jo',
    channel: 'QR',
    status: 'Ready to collect',
    statusColour: '#16a34a',
    minutes: 15,
    totalPence: 1350,
    payment: 'paid',
    lines: [
      { qty: 1, name: 'Fries (Regular)', mods: [], done: true },
      { qty: 2, name: 'Lemonade', mods: [], done: true },
    ],
  },
];

export const money = (p: number) => `£${(p / 100).toFixed(2)}`;
/** Green under 5 min, amber under 10, red after. */
export const urgency = (m: number) => (m < 5 ? 'ok' : m < 10 ? 'warn' : 'late');
