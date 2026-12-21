/**
 * Report an issue (#41): what staff can say a problem is about, how bad, and where a report has got to. Pure, so the
 * dialog, the Console and the tests share the words.
 */
export const ISSUE_AREAS = ['admin', 'kds', 'kiosk', 'phone', 'printing', 'order', 'payment', 'other'] as const;
export type IssueArea = (typeof ISSUE_AREAS)[number];

export const ISSUE_SEVERITIES = ['stopped', 'broken', 'fyi'] as const;
export type IssueSeverity = (typeof ISSUE_SEVERITIES)[number];

export const ISSUE_STATUSES = ['received', 'looking', 'fixed'] as const;
export type IssueStatus = (typeof ISSUE_STATUSES)[number];

export const AREA_NAMES: Record<IssueArea, string> = {
  admin: 'This admin',
  kds: 'Kitchen display',
  kiosk: 'Kiosk',
  phone: 'Phone ordering',
  printing: 'Printing',
  order: 'An order',
  payment: 'A payment',
  other: 'Something else',
};

export const AREA_HINTS: Record<IssueArea, string> = {
  admin: 'A page, a setting, a report',
  kds: 'Tickets, sounds, the board',
  kiosk: 'Ordering on the tablet',
  phone: 'The QR code menu',
  printing: 'Receipts and tickets',
  order: 'Wrong, missing, stuck',
  payment: 'Card machine, refund, cash',
  other: '',
};

/** "How bad is it?" in each area's own words: the worst case and a problem; the third is always a heads-up. */
const SEVERITY_WORDS: Record<IssueArea, [string, string]> = {
  admin: ['I can’t do something I need to right now', 'Something isn’t working right'],
  kds: ['New orders aren’t showing in the kitchen', 'Something on the board isn’t right'],
  kiosk: ['The kiosk can’t take orders', 'The kiosk is slow or something looks wrong'],
  phone: ['Customers can’t order from their phones', 'Something on the phone menu is wrong'],
  printing: ['Nothing is printing', 'Some tickets or receipts are missing or wrong'],
  order: ['The customer is waiting on it now', 'Something was wrong with it'],
  payment: ['We can’t take card payments', 'A payment or refund went wrong'],
  other: ['We can’t take orders or payments', 'Something isn’t working right'],
};

export function severityName(area: IssueArea, severity: IssueSeverity): string {
  if (severity === 'fyi') return 'Just letting you know';
  return SEVERITY_WORDS[area][severity === 'stopped' ? 0 : 1];
}

export const PLACEHOLDERS: Partial<Record<IssueArea, string>> & { default: string } = {
  order: 'e.g. The customer got the wrong burger, or the order never showed on the kitchen display',
  payment: 'e.g. The card machine said declined but the customer was charged',
  printing: 'e.g. Tickets stopped printing at lunchtime',
  kds: 'e.g. New orders didn’t make a sound',
  kiosk: 'e.g. The kiosk froze on the payment screen',
  default: 'What happened, and what did you expect? Anything you tried helps too.',
};

export const STATUS_NAMES: Record<IssueStatus, string> = { received: 'Received', looking: 'Looking into it', fixed: 'Fixed' };

/** Orders and payments are about one order, so the form asks which. */
export const needsOrder = (area: IssueArea) => area === 'order' || area === 'payment';

/** How a report is quoted: R-1042. */
export const issueRef = (number: number) => `R-${number}`;

export const MAX_ISSUE_TEXT = 2000;
