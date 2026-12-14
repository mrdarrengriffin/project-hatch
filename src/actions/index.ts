import { catalogueActions, soldOutActions } from '~/modules/catalogue/actions';
import { countActions, inventoryActions } from '~/modules/inventory/actions';
import { kdsActions, orderActions } from '~/modules/orders/actions';

/** Astro's action registry: each module defines its own actions; this only names them. */
export const server = {
  ...orderActions,
  kds: kdsActions,
  menu: { ...catalogueActions, ...inventoryActions },
  stock: { ...soldOutActions, ...countActions },
};
