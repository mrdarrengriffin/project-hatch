import { catalogueActions, soldOutActions } from '~/modules/catalogue/actions';
import { countActions, inventoryActions, recipeActions } from '~/modules/inventory/actions';
import { adminOrderActions, kdsActions, kioskPaymentActions, orderActions, statusActions } from '~/modules/orders/actions';
import { settingsActions } from '~/modules/settings/actions';
import { deviceActions, kdsDeviceActions } from '~/modules/devices/actions';
import { kdsPrintActions, receiptLogoActions } from '~/modules/printing/actions';
import { squareSettingsActions } from '~/modules/payments/connection-actions';
import { kdsTerminalActions } from '~/modules/payments/terminal-actions';

/**
 * Astro's action registry: each module defines its own actions; this only names them. The namespace sets the
 * path guard (`src/server/auth/guard.ts`): `menu.*`/`settings.*` owners, `orders.*`/`inventory.*` managers, `kds.*`/`stock.*`
 * staff; `checkout` is public and checks comps itself.
 */
export const server = {
  ...orderActions,
  ...kioskPaymentActions,
  ...deviceActions,
  kds: { ...kdsActions, ...kdsDeviceActions, ...kdsPrintActions, ...kdsTerminalActions },
  orders: adminOrderActions,
  menu: { ...catalogueActions, ...recipeActions },
  inventory: inventoryActions,
  stock: { ...soldOutActions, ...countActions },
  settings: { ...settingsActions, ...statusActions, ...receiptLogoActions, ...squareSettingsActions },
};
