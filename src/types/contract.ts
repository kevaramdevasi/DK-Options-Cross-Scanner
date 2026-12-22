import type { ExchangeId } from './market';

export type OptionType = 'Call' | 'Put';

export interface Greeks {
  delta: number | null;
  gamma: number | null;
  theta: number | null;
  vega: number | null;
  markIv: number | null;
}

export interface NormalizedContract {
  id: string;
  exchange: ExchangeId;
  symbol: string;
  productId?: number;
  asset: string;
  strike: number;
  optionType: OptionType;
  /** Exact settlement/delivery timestamp in epoch milliseconds (UTC) */
  expiryMs: number;
  /** ISO string in UTC, e.g. 2026-12-25T12:00:00Z */
  expiryIso: string;
  /** UTC calendar date key, e.g. 2026-12-25 */
  expiryDateKey: string;
  /** DD-MM-YYYY format used by Delta REST */
  deltaExpiryParam: string;
  /** DDMMYY format used by Delta ob_l1 option chain WS */
  deltaChainSuffix: string;
  settlementCurrency: string;
  quoteCurrency: string;
  /** Base underlying quantity per 1 contract unit (Delta: e.g. 0.001 BTC; Bybit: 1 base unit) */
  contractMultiplier: number;
  /** Whether API bid/ask sizes are expressed in contracts (must multiply) or base units */
  sizeUnit: 'contracts' | 'base';
  /** Premium quotation unit: per 1 unit of underlying coin */
  premiumUnit: 'per_underlying';
  minOrderQty: number | null;
  qtyStep: number | null;
  tradingStatus: string;
  /** True when actively tradable (not halted/disrupted) */
  isTradable: boolean;
  /** Raw fee metadata returned by exchange API, if available */
  apiFees: {
    makerRate: number | null;
    takerRate: number | null;
    premiumCapRate: number | null;
    deliveryFeeRate: number | null;
  };
}

export interface QuoteSnapshot {
  symbol: string;
  exchange: ExchangeId;
  bid: number | null;
  ask: number | null;
  /** Best bid size converted to base coin units (e.g. BTC) */
  bidQtyBase: number | null;
  /** Best ask size converted to base coin units (e.g. BTC) */
  askQtyBase: number | null;
  /** Raw bid size from API (contracts on Delta, base coin on Bybit) */
  bidQtyRaw: number | null;
  /** Raw ask size from API */
  askQtyRaw: number | null;
  lastPrice: number | null;
  markPrice: number | null;
  spotPrice: number | null;
  openInterest: number | null;
  volume: number | null;
  greeks: Greeks;
  /** Epoch ms timestamp of quote update */
  updatedAtMs: number;
  source: 'rest' | 'ws_ticker' | 'ws_ob';
}

export interface OrderBookLevel {
  price: number;
  size: number;
}

export interface OrderBookSnapshot {
  symbol: string;
  exchange: ExchangeId;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  updatedAtMs: number;
}

export type ExpiryBucket = 'daily' | 'weekly' | 'monthly';

export interface ExpiryOption {
  dateKey: string;
  label: string;
  bucket: ExpiryBucket;
  deltaExpiryIso: string | null;
  bybitExpiryIso: string | null;
  deltaExpiryMs: number | null;
  bybitExpiryMs: number | null;
  offsetMinutes: number | null;
  contractCount: number;
}
