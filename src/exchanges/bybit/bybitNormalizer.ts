import type { NormalizedContract, OptionType, QuoteSnapshot } from '../../types/contract';
import { formatDeltaExpiryHelpers, toNum } from '../delta/deltaNormalizer';

export interface BybitRawInstrument {
  symbol?: string;
  status?: string;
  baseCoin?: string;
  quoteCoin?: string;
  settleCoin?: string;
  optionsType?: string;
  deliveryTime?: string | number;
  deliveryFeeRate?: string | number;
  lotSizeFilter?: {
    minOrderQty?: string | number;
    maxOrderQty?: string | number;
    qtyStep?: string | number;
  };
}

export interface BybitRawTicker {
  symbol?: string;
  /** REST fields */
  bid1Price?: string | number;
  bid1Size?: string | number;
  ask1Price?: string | number;
  ask1Size?: string | number;
  markIv?: string | number;
  /** WebSocket tickers.<symbol> fields */
  bidPrice?: string | number;
  bidSize?: string | number;
  askPrice?: string | number;
  askSize?: string | number;
  markPriceIv?: string | number;
  lastPrice?: string | number;
  markPrice?: string | number;
  indexPrice?: string | number;
  underlyingPrice?: string | number;
  openInterest?: string | number;
  volume24h?: string | number;
  delta?: string | number;
  gamma?: string | number;
  theta?: string | number;
  vega?: string | number;
}

export function parseStrikeFromBybitSymbol(symbol: string): number | null {
  // e.g. BTC-25DEC26-45000-C-USDT or ETH-25DEC26-2600-P
  const parts = symbol.split('-');
  if (parts.length < 4) return null;
  const strike = Number(parts[2]);
  return Number.isFinite(strike) && strike > 0 ? strike : null;
}

export function normalizeBybitInstrument(raw: BybitRawInstrument): NormalizedContract | null {
  if (!raw.symbol || !raw.baseCoin || !raw.deliveryTime) return null;
  const ot = raw.optionsType;
  if (ot !== 'Call' && ot !== 'Put') return null;

  const strike = parseStrikeFromBybitSymbol(raw.symbol);
  const expiryMs = Number(raw.deliveryTime);
  if (strike === null || !Number.isFinite(expiryMs) || expiryMs <= 0) return null;

  const helpers = formatDeltaExpiryHelpers(expiryMs);
  const settlementCurrency = (raw.settleCoin || 'USDT').toUpperCase();
  const quoteCurrency = (raw.quoteCoin || 'USDT').toUpperCase();
  const tradingStatus = raw.status || 'unknown';
  const isTradable = tradingStatus === 'Trading';
  const optionType: OptionType = ot;

  return {
    id: `bybit:${raw.symbol}`,
    exchange: 'bybit',
    symbol: raw.symbol,
    asset: raw.baseCoin.toUpperCase(),
    strike,
    optionType,
    expiryMs,
    expiryIso: new Date(expiryMs).toISOString(),
    expiryDateKey: helpers.dateKey,
    deltaExpiryParam: helpers.ddmmyyyy,
    deltaChainSuffix: helpers.ddmmyy,
    settlementCurrency,
    quoteCurrency,
    contractMultiplier: 1,
    sizeUnit: 'base',
    premiumUnit: 'per_underlying',
    minOrderQty: toNum(raw.lotSizeFilter?.minOrderQty),
    qtyStep: toNum(raw.lotSizeFilter?.qtyStep),
    tradingStatus,
    isTradable,
    apiFees: {
      makerRate: null,
      takerRate: null,
      premiumCapRate: null,
      deliveryFeeRate: toNum(raw.deliveryFeeRate),
    },
  };
}

export function normalizeBybitTicker(
  raw: BybitRawTicker,
  timestampMs?: number,
): QuoteSnapshot | null {
  if (!raw.symbol) return null;

  const bid = toNum(raw.bid1Price);
  const ask = toNum(raw.ask1Price);
  const bidQty = toNum(raw.bid1Size);
  const askQty = toNum(raw.ask1Size);

  return {
    symbol: raw.symbol,
    exchange: 'bybit',
    bid: bid !== null && bid > 0 ? bid : null,
    ask: ask !== null && ask > 0 ? ask : null,
    bidQtyBase: bidQty,
    askQtyBase: askQty,
    bidQtyRaw: bidQty,
    askQtyRaw: askQty,
    lastPrice: toNum(raw.lastPrice),
    markPrice: toNum(raw.markPrice),
    spotPrice: toNum(raw.indexPrice) ?? toNum(raw.underlyingPrice),
    openInterest: toNum(raw.openInterest),
    volume: toNum(raw.volume24h),
    greeks: {
      delta: toNum(raw.delta),
      gamma: toNum(raw.gamma),
      theta: toNum(raw.theta),
      vega: toNum(raw.vega),
      markIv: toNum(raw.markIv),
    },
    updatedAtMs: timestampMs && timestampMs > 0 ? timestampMs : Date.now(),
    source: 'rest',
  };
}

export function mergeBybitWsTicker(
  raw: BybitRawTicker,
  prev: QuoteSnapshot | undefined,
  timestampMs: number,
): QuoteSnapshot | null {
  const symbol = raw.symbol;
  if (!symbol) return null;

  const rawBid = raw.bidPrice !== undefined ? raw.bidPrice : raw.bid1Price;
  const rawAsk = raw.askPrice !== undefined ? raw.askPrice : raw.ask1Price;
  const rawBidQty = raw.bidSize !== undefined ? raw.bidSize : raw.bid1Size;
  const rawAskQty = raw.askSize !== undefined ? raw.askSize : raw.ask1Size;
  const rawMarkIv = raw.markPriceIv !== undefined ? raw.markPriceIv : raw.markIv;

  const bid = rawBid !== undefined ? toNum(rawBid) : prev?.bid ?? null;
  const ask = rawAsk !== undefined ? toNum(rawAsk) : prev?.ask ?? null;
  const bidQty = rawBidQty !== undefined ? toNum(rawBidQty) : prev?.bidQtyBase ?? null;
  const askQty = rawAskQty !== undefined ? toNum(rawAskQty) : prev?.askQtyBase ?? null;

  return {
    symbol,
    exchange: 'bybit',
    bid: bid !== null && bid > 0 ? bid : null,
    ask: ask !== null && ask > 0 ? ask : null,
    bidQtyBase: bidQty,
    askQtyBase: askQty,
    bidQtyRaw: bidQty,
    askQtyRaw: askQty,
    lastPrice: raw.lastPrice !== undefined ? toNum(raw.lastPrice) : prev?.lastPrice ?? null,
    markPrice: raw.markPrice !== undefined ? toNum(raw.markPrice) : prev?.markPrice ?? null,
    spotPrice:
      raw.indexPrice !== undefined
        ? toNum(raw.indexPrice)
        : raw.underlyingPrice !== undefined
          ? toNum(raw.underlyingPrice)
          : prev?.spotPrice ?? null,
    openInterest: raw.openInterest !== undefined ? toNum(raw.openInterest) : prev?.openInterest ?? null,
    volume: raw.volume24h !== undefined ? toNum(raw.volume24h) : prev?.volume ?? null,
    greeks: {
      delta: raw.delta !== undefined ? toNum(raw.delta) : prev?.greeks.delta ?? null,
      gamma: raw.gamma !== undefined ? toNum(raw.gamma) : prev?.greeks.gamma ?? null,
      theta: raw.theta !== undefined ? toNum(raw.theta) : prev?.greeks.theta ?? null,
      vega: raw.vega !== undefined ? toNum(raw.vega) : prev?.greeks.vega ?? null,
      markIv: rawMarkIv !== undefined ? toNum(rawMarkIv) : prev?.greeks.markIv ?? null,
    },
    updatedAtMs: timestampMs > 0 ? timestampMs : Date.now(),
    source: 'ws_ticker',
  };
}
