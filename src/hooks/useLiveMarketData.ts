import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ExchangeDiagnostic, FeeConfig, MatchMode } from '../types/market';
import type { NormalizedContract, QuoteSnapshot } from '../types/contract';
import { fetchDeltaProducts, fetchDeltaTickers } from '../exchanges/delta/deltaRest';
import { DeltaWebSocketClient, DELTA_WS_URL } from '../exchanges/delta/deltaWebSocket';
import { normalizeDeltaWsMessage } from '../exchanges/delta/deltaNormalizer';
import { fetchBybitInstruments, fetchBybitTickers } from '../exchanges/bybit/bybitRest';
import { BybitWebSocketClient, BYBIT_WS_URL } from '../exchanges/bybit/bybitWebSocket';
import { mergeBybitWsTicker } from '../exchanges/bybit/bybitNormalizer';
import { matchContracts } from '../engine/contractMatcher';
import { computeOpportunity } from '../engine/spreadCalculator';
import type { DirectionFilter } from '../types/opportunity';

const REST_REFRESH_INTERVAL_SEC = 30;
const WS_BATCH_FLUSH_MS = 250; // Batches incoming WS frames so table never thrashes

export interface PriceFlash {
  deltaBid?: 'up' | 'down';
  deltaAsk?: 'up' | 'down';
  bybitBid?: 'up' | 'down';
  bybitAsk?: 'up' | 'down';
}

const DEFAULT_DIAG = (exchange: 'delta' | 'bybit'): ExchangeDiagnostic => ({
  exchange,
  restStatus: 'LOADING',
  wsStatus: 'CONNECTING',
  restLatencyMs: null,
  lastRestSyncMs: null,
  lastWsMessageMs: null,
  wsMessageCount: 0,
  wsReconnectCount: 0,
  totalInstruments: 0,
  supportedAssets: [],
  subscribedTopics: 0,
  lastError: null,
  endpointRest: exchange === 'delta' ? '/api/delta/*' : '/api/bybit/*',
  endpointWs: exchange === 'delta' ? DELTA_WS_URL : BYBIT_WS_URL,
});

export function useLiveMarketData(
  matchMode: MatchMode,
  selectedAssets: string[],
  directionFilter: DirectionFilter,
  feeConfig: FeeConfig,
  paused: boolean,
  expandedBybitSymbol: string | null,
) {
  const [deltaContracts, setDeltaContracts] = useState<NormalizedContract[]>([]);
  const [bybitContracts, setBybitContracts] = useState<NormalizedContract[]>([]);
  const [isInitializing, setIsInitializing] = useState(true);
  const [nextRefreshSec, setNextRefreshSec] = useState(REST_REFRESH_INTERVAL_SEC);
  const [clockNow, setClockNow] = useState(() => Date.now());

  useEffect(() => {
    const t = window.setInterval(() => setClockNow(Date.now()), 15_000);
    return () => clearInterval(t);
  }, []);

  const [deltaDiag, setDeltaDiag] = useState<ExchangeDiagnostic>(() => DEFAULT_DIAG('delta'));
  const [bybitDiag, setBybitDiag] = useState<ExchangeDiagnostic>(() => DEFAULT_DIAG('bybit'));

  // Mutable live quote stores for zero-lag WS batching
  const deltaQuotesRef = useRef<Map<string, QuoteSnapshot>>(new Map());
  const bybitQuotesRef = useRef<Map<string, QuoteSnapshot>>(new Map());
  const deltaContractMapRef = useRef<Map<string, NormalizedContract>>(new Map());
  const pendingFlashesRef = useRef<Map<string, PriceFlash>>(new Map());

  // Display snapshots pushed to React (frozen when paused)
  const [displayDeltaQuotes, setDisplayDeltaQuotes] = useState<Map<string, QuoteSnapshot>>(
    () => new Map(),
  );
  const [displayBybitQuotes, setDisplayBybitQuotes] = useState<Map<string, QuoteSnapshot>>(
    () => new Map(),
  );
  const [flashes, setFlashes] = useState<Map<string, PriceFlash>>(() => new Map());

  const deltaWsRef = useRef<DeltaWebSocketClient | null>(null);
  const bybitWsRef = useRef<BybitWebSocketClient | null>(null);
  const dirtyRef = useRef(false);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const deltaMsgCountRef = useRef(0);
  const bybitMsgCountRef = useRef(0);
  const deltaLastWsRef = useRef<number | null>(null);
  const bybitLastWsRef = useRef<number | null>(null);

  const recordFlash = useCallback(
    (symbol: string, field: keyof PriceFlash, prevVal: number | null, nextVal: number | null) => {
      if (prevVal === null || nextVal === null || prevVal === nextVal) return;
      const dir: 'up' | 'down' = nextVal > prevVal ? 'up' : 'down';
      const existing = pendingFlashesRef.current.get(symbol) || {};
      existing[field] = dir;
      pendingFlashesRef.current.set(symbol, existing);
    },
    [],
  );

  // Flush batched quote updates into React state at a smooth cadence
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (pausedRef.current || !dirtyRef.current) return;
      dirtyRef.current = false;

      setDisplayDeltaQuotes(new Map(deltaQuotesRef.current));
      setDisplayBybitQuotes(new Map(bybitQuotesRef.current));

      if (pendingFlashesRef.current.size > 0) {
        setFlashes(new Map(pendingFlashesRef.current));
        pendingFlashesRef.current.clear();
      }

      setDeltaDiag((prev) => ({
        ...prev,
        wsMessageCount: deltaMsgCountRef.current,
        lastWsMessageMs: deltaLastWsRef.current,
        subscribedTopics: deltaWsRef.current?.topicCount ?? 0,
      }));
      setBybitDiag((prev) => ({
        ...prev,
        wsMessageCount: bybitMsgCountRef.current,
        lastWsMessageMs: bybitLastWsRef.current,
        subscribedTopics: bybitWsRef.current?.topicCount ?? 0,
      }));
    }, WS_BATCH_FLUSH_MS);

    return () => clearInterval(timer);
  }, []);

  // Immediately sync latest buffered quotes when user clicks Resume
  useEffect(() => {
    if (!paused) {
      setDisplayDeltaQuotes(new Map(deltaQuotesRef.current));
      setDisplayBybitQuotes(new Map(bybitQuotesRef.current));
    }
  }, [paused]);

  // Clear flash classes shortly after they render so next price change can re-trigger
  useEffect(() => {
    if (flashes.size === 0) return;
    const t = window.setTimeout(() => setFlashes(new Map()), 580);
    return () => clearTimeout(t);
  }, [flashes]);

  // REST Reconciliation helper (discovers instruments & snapshots tickers)
  const syncRestMarketData = useCallback(async (isInitial: boolean) => {
    if (isInitial) setIsInitializing(true);

    try {
      // Step 1: Discover Delta products first so we know which coins overlap!
      const deltaProdRes = await fetchDeltaProducts();
      const dContracts = deltaProdRes.contracts;
      const dAssets = [...new Set(dContracts.map((c) => c.asset))].sort();
      const dMap = new Map<string, NormalizedContract>();
      for (const c of dContracts) dMap.set(c.symbol, c);
      deltaContractMapRef.current = dMap;
      setDeltaContracts(dContracts);

      setDeltaDiag((prev) => ({
        ...prev,
        restStatus: 'OK',
        restLatencyMs: deltaProdRes.latencyMs,
        totalInstruments: dContracts.length,
        supportedAssets: dAssets,
        lastError: prev.wsStatus === 'LIVE' ? null : prev.lastError,
      }));

      // Step 2: Query Bybit instruments & tickers for Delta's assets + all known Bybit option coins
      const candidateCoins = [
        ...new Set([
          ...dAssets,
          'BTC',
          'ETH',
          'XAUT',
          'SOL',
          'XRP',
          'DOGE',
          'MNT',
          'HYPE',
          'BNB',
        ]),
      ];

      const [deltaTickRes, bybitInstRes, bybitTickRes] = await Promise.allSettled([
        fetchDeltaTickers(dAssets, dMap),
        fetchBybitInstruments(candidateCoins),
        fetchBybitTickers(candidateCoins),
      ]);

      if (deltaTickRes.status === 'fulfilled') {
        for (const q of deltaTickRes.value.quotes) {
          const prev = deltaQuotesRef.current.get(q.symbol);
          if (prev) {
            recordFlash(q.symbol, 'deltaBid', prev.bid, q.bid);
            recordFlash(q.symbol, 'deltaAsk', prev.ask, q.ask);
          }
          deltaQuotesRef.current.set(q.symbol, q);
        }
        setDeltaDiag((prev) => ({
          ...prev,
          restStatus: 'OK',
          restLatencyMs: deltaTickRes.value.latencyMs,
          lastRestSyncMs: Date.now(),
        }));
        dirtyRef.current = true;
      } else {
        setDeltaDiag((prev) => ({
          ...prev,
          restStatus: 'ERROR',
          lastError: deltaTickRes.reason instanceof Error ? deltaTickRes.reason.message : String(deltaTickRes.reason),
        }));
      }

      if (bybitInstRes.status === 'fulfilled') {
        const bContracts = bybitInstRes.value.contracts;
        const bAssets = [...new Set(bContracts.map((c) => c.asset))].sort();
        setBybitContracts(bContracts);
        setBybitDiag((prev) => ({
          ...prev,
          restStatus: 'OK',
          restLatencyMs: bybitInstRes.value.latencyMs,
          totalInstruments: bContracts.length,
          supportedAssets: bAssets,
          lastError: prev.wsStatus === 'LIVE' ? null : prev.lastError,
        }));
      } else {
        setBybitDiag((prev) => ({
          ...prev,
          restStatus: 'ERROR',
          lastError: bybitInstRes.reason instanceof Error ? bybitInstRes.reason.message : String(bybitInstRes.reason),
        }));
      }

      if (bybitTickRes.status === 'fulfilled') {
        for (const q of bybitTickRes.value.quotes) {
          const prev = bybitQuotesRef.current.get(q.symbol);
          if (prev) {
            recordFlash(q.symbol, 'bybitBid', prev.bid, q.bid);
            recordFlash(q.symbol, 'bybitAsk', prev.ask, q.ask);
          }
          bybitQuotesRef.current.set(q.symbol, q);
        }
        setBybitDiag((prev) => ({
          ...prev,
          restStatus: 'OK',
          restLatencyMs: bybitTickRes.value.latencyMs,
          lastRestSyncMs: Date.now(),
        }));
        dirtyRef.current = true;
      } else {
        setBybitDiag((prev) => ({
          ...prev,
          restStatus: 'ERROR',
          lastError: bybitTickRes.reason instanceof Error ? bybitTickRes.reason.message : String(bybitTickRes.reason),
        }));
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Delta Exchange India REST API';
      setDeltaDiag((prev) => ({
        ...prev,
        restStatus: 'ERROR',
        lastError: msg,
      }));
      // Still attempt Bybit discovery so diagnostics show exact status per exchange
      try {
        const fallbackCoins = ['BTC', 'ETH', 'XAUT', 'SOL', 'XRP', 'DOGE', 'MNT', 'HYPE', 'BNB'];
        const [bybitInst, bybitTick] = await Promise.all([
          fetchBybitInstruments(fallbackCoins),
          fetchBybitTickers(fallbackCoins),
        ]);
        setBybitContracts(bybitInst.contracts);
        for (const q of bybitTick.quotes) {
          bybitQuotesRef.current.set(q.symbol, q);
        }
        setBybitDiag((prev) => ({
          ...prev,
          restStatus: 'OK',
          restLatencyMs: bybitTick.latencyMs,
          lastRestSyncMs: Date.now(),
          totalInstruments: bybitInst.contracts.length,
          supportedAssets: [...new Set(bybitInst.contracts.map((c) => c.asset))].sort(),
          lastError: null,
        }));
        dirtyRef.current = true;
      } catch (bErr) {
        setBybitDiag((prev) => ({
          ...prev,
          restStatus: 'ERROR',
          lastError: bErr instanceof Error ? bErr.message : String(bErr),
        }));
      }
    } finally {
      if (!pausedRef.current) {
        setDisplayDeltaQuotes(new Map(deltaQuotesRef.current));
        setDisplayBybitQuotes(new Map(bybitQuotesRef.current));
        dirtyRef.current = false;
      }
      if (isInitial) setIsInitializing(false);
    }
  }, [recordFlash]);

  // Initial load + periodic REST reconciliation countdown
  useEffect(() => {
    void syncRestMarketData(true);
    setNextRefreshSec(REST_REFRESH_INTERVAL_SEC);

    const countdown = window.setInterval(() => {
      setNextRefreshSec((prev) => {
        if (prev <= 1) {
          void syncRestMarketData(false);
          return REST_REFRESH_INTERVAL_SEC;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(countdown);
  }, [syncRestMarketData]);

  // Match contracts deterministically whenever instruments or matchMode change
  const matchResult = useMemo(
    () => matchContracts(deltaContracts, bybitContracts, matchMode),
    [deltaContracts, bybitContracts, matchMode],
  );

  // Initialize & clean up WebSocket clients once
  useEffect(() => {
    const deltaWs = new DeltaWebSocketClient({
      onStatus: (status, err) => {
        setDeltaDiag((prev) => ({
          ...prev,
          wsStatus: status,
          lastError: err ?? (status === 'LIVE' ? null : prev.lastError),
        }));
      },
      onReconnect: () => {
        setDeltaDiag((prev) => ({ ...prev, wsReconnectCount: prev.wsReconnectCount + 1 }));
      },
      onMessage: (msg) => {
        const sym = msg.sy ?? msg.symbol;
        if (!sym) return;
        const contract = deltaContractMapRef.current.get(sym);
        const prev = deltaQuotesRef.current.get(sym);
        const updated = normalizeDeltaWsMessage(msg, prev, contract);
        if (!updated) return;

        deltaMsgCountRef.current += 1;
        deltaLastWsRef.current = Date.now();
        if (prev) {
          recordFlash(sym, 'deltaBid', prev.bid, updated.bid);
          recordFlash(sym, 'deltaAsk', prev.ask, updated.ask);
        }
        deltaQuotesRef.current.set(sym, updated);
        dirtyRef.current = true;
      },
    });

    const bybitWs = new BybitWebSocketClient({
      onStatus: (status, err) => {
        setBybitDiag((prev) => ({
          ...prev,
          wsStatus: status,
          lastError: err ?? (status === 'LIVE' ? null : prev.lastError),
        }));
      },
      onReconnect: () => {
        setBybitDiag((prev) => ({ ...prev, wsReconnectCount: prev.wsReconnectCount + 1 }));
      },
      onTicker: (raw, ts) => {
        if (!raw.symbol) return;
        const prev = bybitQuotesRef.current.get(raw.symbol);
        const updated = mergeBybitWsTicker(raw, prev, ts);
        if (!updated) return;

        bybitMsgCountRef.current += 1;
        bybitLastWsRef.current = Date.now();
        if (prev) {
          recordFlash(raw.symbol, 'bybitBid', prev.bid, updated.bid);
          recordFlash(raw.symbol, 'bybitAsk', prev.ask, updated.ask);
        }
        bybitQuotesRef.current.set(raw.symbol, updated);
        dirtyRef.current = true;
      },
      onOrderBookTop: (top) => {
        const prev = bybitQuotesRef.current.get(top.symbol);
        if (!prev) return;
        bybitMsgCountRef.current += 1;
        bybitLastWsRef.current = Date.now();
        recordFlash(top.symbol, 'bybitBid', prev.bid, top.bid);
        recordFlash(top.symbol, 'bybitAsk', prev.ask, top.ask);
        bybitQuotesRef.current.set(top.symbol, {
          ...prev,
          bid: top.bid,
          bidQtyBase: top.bidSize,
          bidQtyRaw: top.bidSize,
          ask: top.ask,
          askQtyBase: top.askSize,
          askQtyRaw: top.askSize,
          updatedAtMs: top.timestampMs,
          source: 'ws_ob',
        });
        dirtyRef.current = true;
      },
    });

    deltaWsRef.current = deltaWs;
    bybitWsRef.current = bybitWs;

    return () => {
      deltaWs.close();
      bybitWs.close();
      deltaWsRef.current = null;
      bybitWsRef.current = null;
    };
  }, [recordFlash]);

  // Dynamically manage WebSocket subscriptions for live public feeds
  useEffect(() => {
    if (deltaContracts.length === 0 && bybitContracts.length === 0) return;

    const targetPairs =
      selectedAssets.length > 0
        ? matchResult.matchedPairs.filter((p) => selectedAssets.includes(p.asset))
        : matchResult.matchedPairs;

    // Delta ob_l1 supports option-chain suffix subscriptions like BTC-251226
    const deltaChainSet = new Set<string>();
    const deltaSource = targetPairs.length > 0 ? targetPairs.map((p) => p.delta) : deltaContracts;
    const targetDelta = selectedAssets.length > 0 ? deltaSource.filter((c) => selectedAssets.includes(c.asset)) : deltaSource;
    for (const c of targetDelta) {
      deltaChainSet.add(`${c.asset}-${c.deltaChainSuffix}`);
    }
    const deltaSymbols = [...deltaChainSet];

    // Bybit: subscribe tickers for up to 160 active near-term contracts
    const bybitSource = targetPairs.length > 0 ? targetPairs.map((p) => p.bybit) : bybitContracts;
    const targetBybit = selectedAssets.length > 0 ? bybitSource.filter((c) => selectedAssets.includes(c.asset)) : bybitSource;
    const sortedByExpiry = [...targetBybit].sort((a, b) => a.expiryMs - b.expiryMs);
    const bybitTickerSymbols = sortedByExpiry.slice(0, 160).map((c) => c.symbol);
    const bybitOrderbookSymbols = expandedBybitSymbol
      ? [expandedBybitSymbol]
      : sortedByExpiry.slice(0, 12).map((c) => c.symbol);

    if (deltaSymbols.length > 0) {
      deltaWsRef.current?.connect(deltaSymbols);
    }

    if (bybitTickerSymbols.length > 0) {
      bybitWsRef.current?.connect(bybitTickerSymbols, bybitOrderbookSymbols);
    }
  }, [deltaContracts, bybitContracts, matchResult.matchedPairs, selectedAssets, expandedBybitSymbol]);

  // Compute all opportunities from display snapshots
  const opportunities = useMemo(() => {
    return matchResult.matchedPairs.map((pair) =>
      computeOpportunity(
        pair,
        displayDeltaQuotes.get(pair.delta.symbol) ?? null,
        displayBybitQuotes.get(pair.bybit.symbol) ?? null,
        directionFilter,
        feeConfig,
        clockNow,
      ),
    );
  }, [
    matchResult.matchedPairs,
    displayDeltaQuotes,
    displayBybitQuotes,
    directionFilter,
    feeConfig,
    clockNow,
  ]);

  const manualRefresh = useCallback(() => {
    setNextRefreshSec(REST_REFRESH_INTERVAL_SEC);
    void syncRestMarketData(false);
  }, [syncRestMarketData]);

  return {
    isInitializing,
    nextRefreshSec,
    manualRefresh,
    deltaDiag,
    bybitDiag,
    deltaContracts,
    bybitContracts,
    matchResult,
    opportunities,
    displayDeltaQuotes,
    displayBybitQuotes,
    flashes,
  };
}
