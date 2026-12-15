/**
 * Square's sandbox has no real card machines: checkouts sent to these device ids play out a fixed outcome
 * (developer.squareup.com/docs/devtools/sandbox/testing#terminal-api-checkouts). In test mode a kiosk "pairs" with
 * one of these. Approved amounts are capped (Square says $25 in USD terms); larger ones stay pending until timeout.
 */
export const TEST_DEVICES = [
  { id: '9fa747a2-25ff-48ee-b078-04381f7c828f', name: 'Test card machine: approves' },
  { id: '22cd266c-6246-4c06-9983-67f0c26346b0', name: 'Test card machine: approves with a 20% tip' },
  { id: '841100b9-ee60-4537-9bcf-e30b2ba5e215', name: 'Test card machine: customer cancels' },
  { id: '0a956d49-619a-4530-8e5e-8eac603ffc5e', name: 'Test card machine: times out' },
  { id: 'da40d603-c2ea-4a65-8cfd-f42e36dab0c7', name: 'Test card machine: never picked up' },
] as const;

export type TestDeviceId = (typeof TEST_DEVICES)[number]['id'];
