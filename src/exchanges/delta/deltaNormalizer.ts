import type { NormalizedContract, OptionType, QuoteSnapshot } from '../../types/contract';

export interface DeltaRawProduct {
  id?: number;
  symbol?: string;
  contract_type?: string;
  strike_price?: string | number;
  settlement_time?: string;
  state?: string;
  trading_status?: string;
  contract_value?: string | number;
  contract_unit_currency?: string;
  maker_commission_rate?: string | number;
  taker_commission_rate?: string | number;
  underlying_asset?: { symbol?: string };
  settling_asset?: { symbol?: string };
  quoting_asset?: { symbol?: string };
  product_specs?: {
    premium_commission_rate?: string | number;
  };
}

export interface DeltaRawTicker {
  product_id?: number;
  symbol?: string;
  contract_type?: string;
  strike_price?: string | number;
  underlying_asset_symbol?: string;
  contract_value?: string | number;
  mark_price?: string | number;
  close?: string | number;
  spot_price?: string | number;
  oi?: string | number;
  volume?: string | number;
  timestamp?: number;
  product_trading_status?: string;
  quotes?: {
    best_bid?: string | number | null;
    best_ask?: string | number | null;
    bid_size?: string | number | null;
    ask_size?: string | number | null;
    mark_iv?: string | number | null;
  };
  greeks?: {
    delta?: string | number | null;
    gamma?: string | number | null;
    theta?: string | number | null;
    vega?: string | number | null;
    spot?: string | number | null;
  };
}

export function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function formatDeltaExpiryHelpers(expiryMs: number): {
  dateKey: string;
  ddmmyyyy: string;
  ddmmyy: string;
} {
  const d = new Date(expiryMs);
  const yyyy = d.getUTCFullYear();
  const yy = String(yyyy).slice(-2);
  const mm = pad2(d.getUTCMonth() + 1);
  const dd = pad2(d.getUTCDate());
  return {
    dateKey: `${yyyy}-${mm}-${dd}`,
    ddmmyyyy: `${dd}-${mm}-${yyyy}`,
    ddmmyy: `${dd}${mm}${yy}`,
  };
}

export function normalizeDeltaProduct(raw: DeltaRawProduct): NormalizedContract | null {
  if (!raw.symbol || !raw.settlement_time) return null;
  const ct = raw.contract_type;
  if (ct !== 'call_options' && ct !== 'put_options') return null;

  const asset = (raw.underlying_asset?.symbol || '').toUpperCase().trim();
  const strike = toNum(raw.strike_price);
  const expiryMs = Date.parse(raw.settlement_time);
  const multiplier = toNum(raw.contract_value);

  if (!asset || strike === null || !Number.isFinite(expiryMs) || !multiplier || multiplier <= 0) {
    return null;
  }

  const optionType: OptionType = ct === 'call_options' ? 'Call' : 'Put';
  const helpers = formatDeltaExpiryHelpers(expiryMs);
  const settlementCurrency = (raw.settling_asset?.symbol || 'USD').toUpperCase();
  const quoteCurrency = (raw.quoting_asset?.symbol || 'USD').toUpperCase();
  const tradingStatus = raw.trading_status || raw.state || 'unknown';
  const isTradable =
    raw.state === 'live' &&
    (tradingStatus === 'operational' || tradingStatus === 'live' || tradingStatus === 'disrupted_post_only');

  return {
    id: `delta:${raw.symbol}`,
    exchange: 'delta',
    symbol: raw.symbol,
    productId: raw.id,
    asset,
    strike,
    optionType,
    expiryMs,
    expiryIso: new Date(expiryMs).toISOString(),
    expiryDateKey: helpers.dateKey,
    deltaExpiryParam: helpers.ddmmyyyy,
    deltaChainSuffix: helpers.ddmmyy,
    settlementCurrency,
    quoteCurrency,
    contractMultiplier: multiplier,
    sizeUnit: 'contracts',
    premiumUnit: 'per_underlying',
    minOrderQty: multiplier,
    qtyStep: multiplier,
    tradingStatus,
    isTradable,
    apiFees: {
      makerRate: toNum(raw.maker_commission_rate),
      takerRate: toNum(raw.taker_commission_rate),
      premiumCapRate: toNum(raw.product_specs?.premium_commission_rate),
      deliveryFeeRate: null,
    },
  };
}

export function normalizeDeltaTimestampMs(ts: unknown): number {
  const n = toNum(ts);
  if (!n || n <= 0) return Date.now();
  // Delta returns microseconds (> 1e14) or milliseconds (> 1e12)
  if (n > 1e14) return Math.floor(n / 1000);
  if (n > 1e11) return Math.floor(n);
  return Math.floor(n * 1000);
}

export function normalizeDeltaTicker(
  raw: DeltaRawTicker,
  contract?: NormalizedContract,
): QuoteSnapshot | null {
  const symbol = raw.symbol;
  if (!symbol) return null;

  const multiplier = contract?.contractMultiplier ?? toNum(raw.contract_value) ?? 0;
  const bid = toNum(raw.quotes?.best_bid);
  const ask = toNum(raw.quotes?.best_ask);
  const bidRaw = toNum(raw.quotes?.bid_size);
  const askRaw = toNum(raw.quotes?.ask_size);

  return {
    symbol,
    exchange: 'delta',
    bid: bid !== null && bid > 0 ? bid : null,
    ask: ask !== null && ask > 0 ? ask : null,
    bidQtyRaw: bidRaw,
    askQtyRaw: askRaw,
    bidQtyBase: bidRaw !== null && multiplier > 0 ? bidRaw * multiplier : null,
    askQtyBase: askRaw !== null && multiplier > 0 ? askRaw * multiplier : null,
    lastPrice: toNum(raw.close),
    markPrice: toNum(raw.mark_price),
    spotPrice: toNum(raw.spot_price) ?? toNum(raw.greeks?.spot),
    openInterest: toNum(raw.oi),
    volume: toNum(raw.volume),
    greeks: {
      delta: toNum(raw.greeks?.delta),
      gamma: toNum(raw.greeks?.gamma),
      theta: toNum(raw.greeks?.theta),
      vega: toNum(raw.greeks?.vega),
      markIv: toNum(raw.quotes?.mark_iv),
    },
    updatedAtMs: normalizeDeltaTimestampMs(raw.timestamp),
    source: 'rest',
  };
}

export interface DeltaWsObL1Message {
  type?: string;
  /** Live Delta ob_l1 abbreviated fields */
  sy?: string;
  bp?: string | number | null;
  bs?: string | number | null;
  ap?: string | number | null;
  as?: string | number | null;
  ts?: number;
  lts?: number;
  /** Verbose fallback fields (for other/future Delta channels) */
  symbol?: string;
  best_bid?: string | number | null;
  best_ask?: string | number | null;
  best_bid_size?: string | number | null;
  best_ask_size?: string | number | null;
  bid_size?: string | number | null;
  ask_size?: string | number | null;
  bid_qty?: string | number | null;
  ask_qty?: string | number | null;
  last_price?: string | number | null;
  mark_price?: string | number | null;
  timestamp?: number;
  quotes?: {
    best_bid?: string | number | null;
    best_ask?: string | number | null;
    bid_size?: string | number | null;
    ask_size?: string | number | null;
    mark_iv?: string | number | null;
  };
}

export function normalizeDeltaWsMessage(
  msg: DeltaWsObL1Message,
  prev: QuoteSnapshot | undefined,
  contract: NormalizedContract | undefined,
): QuoteSnapshot | null {
  const symbol = msg.sy ?? msg.symbol;
  if (!symbol || !contract) return null;

  const multiplier = contract.contractMultiplier;
  const rawBid = msg.bp !== undefined ? msg.bp : msg.best_bid !== undefined ? msg.best_bid : msg.quotes?.best_bid;
  const rawAsk = msg.ap !== undefined ? msg.ap : msg.best_ask !== undefined ? msg.best_ask : msg.quotes?.best_ask;
  const rawBidQty =
    msg.bs ?? msg.bid_qty ?? msg.best_bid_size ?? msg.bid_size ?? msg.quotes?.bid_size;
  const rawAskQty =
    msg.as ?? msg.ask_qty ?? msg.best_ask_size ?? msg.ask_size ?? msg.quotes?.ask_size;

  const bidNum = rawBid !== undefined ? toNum(rawBid) : prev?.bid ?? null;
  const askNum = rawAsk !== undefined ? toNum(rawAsk) : prev?.ask ?? null;
  const bidQtyNum = rawBidQty !== undefined ? toNum(rawBidQty) : prev?.bidQtyRaw ?? null;
  const askQtyNum = rawAskQty !== undefined ? toNum(rawAskQty) : prev?.askQtyRaw ?? null;
  const rawTs = msg.ts ?? msg.lts ?? msg.timestamp;

  return {
    symbol,
    exchange: 'delta',
    bid: bidNum !== null && bidNum > 0 ? bidNum : null,
    ask: askNum !== null && askNum > 0 ? askNum : null,
    bidQtyRaw: bidQtyNum,
    askQtyRaw: askQtyNum,
    bidQtyBase: bidQtyNum !== null && multiplier > 0 ? bidQtyNum * multiplier : null,
    askQtyBase: askQtyNum !== null && multiplier > 0 ? askQtyNum * multiplier : null,
    lastPrice: msg.last_price !== undefined ? toNum(msg.last_price) : prev?.lastPrice ?? null,
    markPrice: msg.mark_price !== undefined ? toNum(msg.mark_price) : prev?.markPrice ?? null,
    spotPrice: prev?.spotPrice ?? null,
    openInterest: prev?.openInterest ?? null,
    volume: prev?.volume ?? null,
    greeks: prev?.greeks ?? {
      delta: null,
      gamma: null,
      theta: null,
      vega: null,
      markIv: null,
    },
    updatedAtMs: normalizeDeltaTimestampMs(rawTs),
    source: 'ws_ob',
  };
}
