const londonDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/London',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The trading day an order belongs to, as YYYY-MM-DD in Europe/London. Order numbers reset on it. */
export function businessDate(at: Date = new Date()): string {
  return londonDate.format(at);
}
