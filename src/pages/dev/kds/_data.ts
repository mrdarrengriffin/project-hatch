/** Made-up demo tickets for the KDS concept pages (dev only). */

export interface DemoLine {
  qty: number;
  name: string;
  mods: string[];
  done?: boolean;
  allergens?: string[];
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
}

export const STATUSES = [
  { name: 'New', colour: '#f59e0b', count: 3 },
  { name: 'Preparing', colour: '#e11d48', count: 3 },
  { name: 'Ready to collect', colour: '#16a34a', count: 2 },
] as const;

export const TICKETS: DemoTicket[] = [
  {
    number: 41,
    name: 'Sam',
    channel: 'Kiosk',
    status: 'New',
    statusColour: '#f59e0b',
    minutes: 1,
    totalPence: 2150,
    payment: 'cash_due',
    lines: [
      { qty: 1, name: 'Classic Burger (Double)', mods: ['Bacon', 'No onion'] },
      { qty: 1, name: 'Fries (Large)', mods: ['Cajun salt'], allergens: ['celery'] },
      { qty: 2, name: 'Cola', mods: [] },
    ],
  },
  {
    number: 40,
    name: 'Priya',
    channel: 'QR',
    status: 'New',
    statusColour: '#f59e0b',
    minutes: 3,
    totalPence: 1825,
    payment: 'paid',
    lines: [
      { qty: 1, name: 'Crispy Chicken', mods: ['Extra cheese', 'No pickles'], allergens: ['milk'] },
      { qty: 1, name: 'Loaded Fries', mods: [] },
    ],
    note: 'Collecting at 12:30',
  },
  {
    number: 39,
    name: 'Staff meal',
    channel: 'Staff',
    status: 'Preparing',
    statusColour: '#e11d48',
    minutes: 6,
    totalPence: 900,
    payment: 'comped',
    lines: [{ qty: 1, name: 'Halloumi Stack', mods: ['Jalapeños'] }],
  },
  {
    number: 38,
    name: 'Tom',
    channel: 'Kiosk',
    status: 'Preparing',
    statusColour: '#e11d48',
    minutes: 9,
    totalPence: 3200,
    payment: 'paid',
    lines: [
      { qty: 2, name: 'Margherita (12 inch)', mods: ['Stuffed crust', 'Olives'], done: true, allergens: ['gluten', 'milk'] },
      { qty: 1, name: 'Pepperoni (10 inch)', mods: ['Fresh chillies'] },
      { qty: 1, name: 'Water', mods: [], done: true },
    ],
  },
  {
    number: 37,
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
