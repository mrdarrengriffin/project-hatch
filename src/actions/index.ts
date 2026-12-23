import { catalogueActions, soldOutActions } from '~/modules/catalogue/actions';
import { countActions, inventoryActions, recipeActions } from '~/modules/inventory/actions';
import { adminOrderActions, kdsActions, kioskPaymentActions, orderActions, statusActions } from '~/modules/orders/actions';
import { settingsActions } from '~/modules/settings/actions';
import { deviceActions, kdsDeviceActions } from '~/modules/devices/actions';
import { kdsPrintActions, printerAddressActions, receiptLogoActions } from '~/modules/printing/actions';
import { paymentConnectionActions } from '~/modules/payments/connection-actions';
import { kdsTerminalActions } from '~/modules/payments/terminal-actions';
import { staffActions } from '~/modules/staff/actions';
import { locationActions } from '~/modules/tenancy/actions';
import { reasonActions } from '~/modules/orders/reason-actions';
import { taxRateActions } from '~/modules/catalogue/tax-rate-actions';
import { photoActions } from '~/modules/ai/actions';
import { issueActions } from '~/modules/issues/actions';
import { kdsNotificationActions, notificationActions } from '~/modules/notifications/actions';
import { searchActions } from '~/modules/search/actions';

/**
 * Astro's action registry: each module defines its own actions; this only names them. The namespace sets the
 * path guard (`src/server/auth/guard.ts`), and each action checks the exact permission (D43); `kds.*`/`stock.*` are also
 * the paired KDS's; `checkout` is public; `support.*` is anyone signed in and the paired KDS.
 */
export const server = {
  ...orderActions,
  ...kioskPaymentActions,
  ...deviceActions,
  kds: { ...kdsActions, ...kdsDeviceActions, ...kdsPrintActions, ...kdsTerminalActions, ...kdsNotificationActions },
  printers: printerAddressActions,
  orders: adminOrderActions,
  menu: { ...catalogueActions, ...recipeActions, ...photoActions },
  inventory: inventoryActions,
  stock: { ...soldOutActions, ...countActions },
  settings: { ...settingsActions, ...statusActions, ...receiptLogoActions, ...paymentConnectionActions, ...locationActions, ...reasonActions, ...taxRateActions },
  staff: staffActions,
  support: issueActions,
  search: searchActions,
  notifications: notificationActions,
};
