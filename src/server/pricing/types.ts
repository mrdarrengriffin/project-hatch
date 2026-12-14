/** What the browser sends: ids and quantities only. Prices always come from the server. */
export interface BasketLineInput {
  productId: string;
  quantity: number;
  extraIds: string[];
}

export interface CatalogProduct {
  id: string;
  name: string;
  pricePence: number;
  soldOut: boolean;
  extras: { id: string; name: string; pricePence: number }[];
}

export interface PricedExtra {
  id: string;
  name: string;
  pricePence: number;
}

export interface PricedLine {
  productId: string;
  name: string;
  quantity: number;
  unitPence: number;
  extras: PricedExtra[];
  /** (unit + extras) × quantity */
  lineTotalPence: number;
}

/** Also the order snapshot stored at payment time. */
export interface PricedBasket {
  lines: PricedLine[];
  subtotalPence: number;
  totalPence: number;
}
