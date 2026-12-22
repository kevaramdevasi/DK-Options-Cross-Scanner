import type { NormalizedContract, OrderBookSnapshot, QuoteSnapshot } from '../../types/contract';
import {
  normalizeBybitInstrument,
  normalizeBybitTicker,
  type BybitRawInstrument,
  type BybitRawTicker,
} from './bybitNormalizer';

async function fetchBybitJson<T>(path: string): Promise<{ data: T; latencyMs: number }> {
  const start = performance.now();
  const res = await fetch(path, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const latencyMs = Math.round(performance.now() - start);
  if (!res.ok) {
    let detail = '';
    try {
      const errJson = (await res.json()) as { retMsg?: string };
      detail = errJson.retMsg || '';
    } catch {
      detail = await res.text().catch(() => '');
    }
    throw new Error(detail || `Bybit API HTTP ${res.status}`);
  }
  const data = (await res.json()) as T;
  return { data, latencyMs };
}

export async function fetchBybitInstruments(baseCoins: string[]): Promise<{
  contracts: NormalizedContract[];
  latencyMs: number;
}> {
  const start = performance.now();
  const settled = await Promise.allSettled(
    baseCoins.map(async (coin) => {
      const { data } = await fetchBybitJson<{
        retCode?: number;
        retMsg?: string;
        result?: { list?: BybitRawInstrument[] };
      }>(`/api/bybit/instruments?baseCoin=${encodeURIComponent(coin)}`);
      if (data.retCode !== 0) {
        throw new Error(data.retMsg || `Bybit instruments error for ${coin}`);
      }
      return (data.result?.list || [])
        .map(normalizeBybitInstrument)
        .filter((c): c is NormalizedContract => c !== null);
    }),
  );

  const contracts: NormalizedContract[] = [];
  let firstError: Error | null = null;
  for (const r of settled) {
    if (r.status === 'fulfilled') {
      contracts.push(...r.value);
    } else if (!firstError) {
      firstError = r.reason instanceof Error ? r.reason : new Error(String(r.reason));
    }
  }
  if (contracts.length === 0 && firstError) throw firstError;

  return { contracts, latencyMs: Math.round(performance.now() - start) };
}

export async function fetchBybitTickers(baseCoins: string[]): Promise<{
  quotes: QuoteSnapshot[];
  latencyMs: number;
}> {
  const start = performance.now();
  const settled = await Promise.allSettled(
    baseCoins.map(async (coin) => {
      const { data } = await fetchBybitJson<{
        retCode?: number;
        retMsg?: string;
        time?: number;
        result?: { list?: BybitRawTicker[] };
      }>(`/api/bybit/tickers?baseCoin=${encodeURIComponent(coin)}`);
      if (data.retCode !== 0) {
        throw new Error(data.retMsg || `Bybit tickers error for ${coin}`);
      }
      const ts = data.time || Date.now();
      return (data.result?.list || [])
        .map((raw) => normalizeBybitTicker(raw, ts))
        .filter((q): q is QuoteSnapshot => q !== null);
    }),
  );

  const quotes: QuoteSnapshot[] = [];
  let firstError: Error | null = null;
  for (const r of settled) {
    if (r.status === 'fulfilled') {
      quotes.push(...r.value);
    } else if (!firstError) {
      firstError = r.reason instanceof Error ? r.reason : new Error(String(r.reason));
    }
  }
  if (quotes.length === 0 && firstError) throw firstError;

  return { quotes, latencyMs: Math.round(performance.now() - start) };
}

export async function fetchBybitOrderBook(
  symbol: string,
  limit = 25,
): Promise<OrderBookSnapshot | null> {
  const { data } = await fetchBybitJson<{
    retCode?: number;
    result?: {
      s?: string;
      b?: Array<[string, string]>;
      a?: Array<[string, string]>;
      ts?: number;
    };
  }>(`/api/bybit/orderbook?symbol=${encodeURIComponent(symbol)}&limit=${limit}`);

  if (data.retCode !== 0 || !data.result) return null;
  const parseLevels = (arr?: Array<[string, string]>) =>
    (arr || [])
      .map(([p, s]) => ({ price: Number(p), size: Number(s) }))
      .filter((lv) => Number.isFinite(lv.price) && Number.isFinite(lv.size) && lv.size > 0);

  return {
    symbol: data.result.s || symbol,
    exchange: 'bybit',
    bids: parseLevels(data.result.b),
    asks: parseLevels(data.result.a),
    updatedAtMs: data.result.ts || Date.now(),
  };
}
