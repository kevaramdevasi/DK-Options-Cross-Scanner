import type { ExchangeId } from './market';
import type { ExpiryBucket, NormalizedContract, OptionType, QuoteSnapshot } from './contract';

export interface MatchedPair {
  pairKey: string;
  asset: string;
  strike: number;
  optionType: OptionType;
  expiryDateKey: string;
  expiryBucket: ExpiryBucket;
  delta: NormalizedContract;
  bybit: NormalizedContract;
  /** Delta expiryMs minus Bybit expiryMs in minutes (e.g. +240 for 12:00 UTC vs 08:00 UTC) */
  expiryOffsetMinutes: number;
  exactExpiryMatch: boolean;
  settlementCurrencyMatch: boolean;
}

export interface UnmatchedRecord {
  symbol: string;
  exchange: ExchangeId;
  asset: string;
  strike: number;
  optionType: OptionType;
  expiryIso: string;
  settlementCurrency: string;
  reason: string;
}

export interface SpreadSide {
  buyOn: ExchangeId;
  sellOn: ExchangeId;
  buyAsk: number;
  sellBid: number;
  buyAskQtyBase: number | null;
  sellBidQtyBase: number | null;
  grossDiffUsd: number;
  grossDiffPct: number;
  maxMatchedQtyBase: number;
}

export interface FeeBreakdown {
  available: boolean;
  buyFeeUsd: number | null;
  sellFeeUsd: number | null;
  conversionCostUsd: number | null;
  totalCostUsd: number | null;
  netEdgeUsd: number | null;
  netEdgePct: number | null;
  note: string;
}

export interface ComputedOpportunity {
  pair: MatchedPair;
  deltaQuote: QuoteSnapshot | null;
  bybitQuote: QuoteSnapshot | null;
  /** Direction A: Buy Delta Ask, Sell Bybit Bid */
  dirA: SpreadSide | null;
  /** Direction B: Buy Bybit Ask, Sell Delta Bid */
  dirB: SpreadSide | null;
  /** Selected direction based on active Direction filter */
  activeDirection: SpreadSide | null;
  /** Displayed Buy On exchange */
  buyOn: ExchangeId | null;
  sellOn: ExchangeId | null;
  diffUsd: number | null;
  diffPct: number | null;
  feeBreakdown: FeeBreakdown;
  /** Net edge in USD (null -> displayed as N/A) */
  netUsd: number | null;
  maxExecutableQtyBase: number;
  isExecutable: boolean;
  isStale: boolean;
  exclusionReasons: string[];
  /** Timestamp of latest quote update on either leg */
  lastUpdatedMs: number;
}

export type TypeFilter = 'all' | 'call' | 'put';

export type SortOption =
  | 'diff_usd_desc'
  | 'diff_pct_desc'
  | 'net_desc'
  | 'strike_asc'
  | 'strike_desc'
  | 'liquidity_desc';

export type DirectionFilter = 'delta_cheaper' | 'bybit_cheaper' | 'both';

export interface FilterState {
  assets: string[];
  /** Empty = all expiries */
  expiryDates: string[];
  /** Optional quick bucket filter: 'all' | 'daily' | 'weekly' | 'monthly' */
  expiryBucket: 'all' | ExpiryBucket;
  type: TypeFilter;
  sort: SortOption;
  minDiffUsd: number;
  minDiffPct: number;
  minPriceUsd: number;
  direction: DirectionFilter;
  /** Secondary column sort override when user clicks a header */
  columnSort: {
    key:
      | 'asset'
      | 'expiry'
      | 'strike'
      | 'type'
      | 'deltaBid'
      | 'deltaAsk'
      | 'bybitBid'
      | 'bybitAsk'
      | 'buyOn'
      | 'diffUsd'
      | 'diffPct'
      | 'net';
    dir: 'asc' | 'desc';
  } | null;
}
