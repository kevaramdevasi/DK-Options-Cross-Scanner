import type { NormalizedContract, QuoteSnapshot } from '../../types/contract';
import {
  normalizeDeltaProduct,
  normalizeDeltaTicker,
  type DeltaRawProduct,
  type DeltaRawTicker,
} from './deltaNormalizer';

export interface DeltaFetchResult<T> {
  data: T;
  latencyMs: number;
  error?: string;
}

async function fetchDeltaJson<T>(path: string): Promise<DeltaFetchResult<T>> {
  const start = performance.now();
  const res = await fetch(path, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });
  const latencyMs = Math.round(performance.now() - start);
  if (!res.ok) {
    let detail = '';
    try {
      const errJson = (await res.json()) as { error?: string };
      detail = errJson.error || '';
    } catch {
      detail = await res.text().catch(() => '');
    }
    throw new Error(detail || `Delta API HTTP ${res.status}`);
  }
  const data = (await res.json()) as T;
  return { data, latencyMs };
}

export async function fetchDeltaProducts(): Promise<{
  contracts: NormalizedContract[];
  latencyMs: number;
}> {
  const { data, latencyMs } = await fetchDeltaJson<{
    success?: boolean;
    result?: DeltaRawProduct[];
    error?: string;
  }>('/api/delta/products');

  if (!data.success && !Array.isArray(data.result)) {
    throw new Error(data.error || 'Delta products response invalid');
  }

  const contracts: NormalizedContract[] = [];
  for (const raw of data.result || []) {
    const normalized = normalizeDeltaProduct(raw);
    if (normalized) contracts.push(normalized);
  }
  return { contracts, latencyMs };
}

export async function fetchDeltaTickers(
  assets: string[],
  contractMap: Map<string, NormalizedContract>,
): Promise<{
  quotes: QuoteSnapshot[];
  latencyMs: number;
}> {
  const params = new URLSearchParams();
  if (assets.length > 0) {
    params.set('underlying_asset_symbols', assets.join(','));
  }
  const { data, latencyMs } = await fetchDeltaJson<{
    success?: boolean;
    result?: DeltaRawTicker[];
    error?: string;
  }>(`/api/delta/tickers?${params.toString()}`);

  if (!data.success && !Array.isArray(data.result)) {
    throw new Error(data.error || 'Delta tickers response invalid');
  }

  const quotes: QuoteSnapshot[] = [];
  for (const raw of data.result || []) {
    if (!raw.symbol) continue;
    const contract = contractMap.get(raw.symbol);
    const q = normalizeDeltaTicker(raw, contract);
    if (q) quotes.push(q);
  }
  return { quotes, latencyMs };
}
