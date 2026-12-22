export type ExchangeId = 'delta' | 'bybit';

export type ConnectionStatus =
  | 'CONNECTING'
  | 'LIVE'
  | 'REST'
  | 'RECONNECTING'
  | 'DISCONNECTED'
  | 'STALE DATA'
  | 'API ACCESS REQUIRED';

export type MatchMode = 'same_date' | 'exact_timestamp';

export interface AssetFeedStatus {
  exchange: ExchangeId;
  asset: string;
  contractCount: number;
  liveQuotesCount: number;
  status: ConnectionStatus;
  lastUpdateMs: number | null;
  errorMessage?: string;
}

export interface ExchangeDiagnostic {
  exchange: ExchangeId;
  restStatus: 'OK' | 'LOADING' | 'ERROR';
  wsStatus: ConnectionStatus;
  restLatencyMs: number | null;
  lastRestSyncMs: number | null;
  lastWsMessageMs: number | null;
  wsMessageCount: number;
  wsReconnectCount: number;
  totalInstruments: number;
  supportedAssets: string[];
  subscribedTopics: number;
  lastError: string | null;
  endpointRest: string;
  endpointWs: string;
}

export interface FeeConfig {
  /** Whether the user has verified/enabled fee subtraction for Net Edge */
  enabled: boolean;
  /** Delta execution side fee rate as fraction of underlying notional (e.g. 0.0001 = 0.01%) */
  deltaRate: number;
  /** Delta premium cap rate (e.g. 0.035 = 3.5% of option premium, observed from product_specs.premium_commission_rate) */
  deltaPremiumCap: number;
  /** Bybit execution side fee rate as fraction of underlying notional (e.g. 0.0003 = 0.03%) */
  bybitRate: number;
  /** Bybit premium cap rate (e.g. 0.125 = 12.5% of option premium) */
  bybitPremiumCap: number;
  /** Estimated USD/USDT conversion or basis slippage in USD per 1 underlying unit */
  fxConversionCostUsd: number;
  /** Use maker or taker label for clarity */
  orderType: 'taker' | 'maker';
}
