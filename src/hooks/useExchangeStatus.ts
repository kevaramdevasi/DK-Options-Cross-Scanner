import { useMemo } from 'react';
import type { AssetFeedStatus, ConnectionStatus, ExchangeDiagnostic } from '../types/market';
import type { NormalizedContract, QuoteSnapshot } from '../types/contract';

export function formatIstTime(ms: number | null): string {
  if (!ms) return '—';
  try {
    return (
      new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      })
        .format(new Date(ms))
        .toUpperCase() + ' IST'
    );
  } catch {
    return new Date(ms).toLocaleTimeString();
  }
}

export function useExchangeStatus(
  selectedAssets: string[],
  deltaContracts: NormalizedContract[],
  bybitContracts: NormalizedContract[],
  deltaQuotes: Map<string, QuoteSnapshot>,
  bybitQuotes: Map<string, QuoteSnapshot>,
  deltaDiag: ExchangeDiagnostic,
  bybitDiag: ExchangeDiagnostic,
  deltaAssetsAll: string[],
  bybitAssetsAll: string[],
) {
  return useMemo(() => {
    const assetsToShow =
      selectedAssets.length > 0
        ? selectedAssets
        : [...new Set([...deltaAssetsAll, ...bybitAssetsAll])].slice(0, 6);

    const resolveAssetStatus = (
      diag: ExchangeDiagnostic,
      liveCount: number,
      hasContracts: boolean,
    ): ConnectionStatus => {
      if (!hasContracts) return 'DISCONNECTED';
      if (diag.restStatus === 'ERROR' && diag.wsStatus !== 'LIVE') {
        if (diag.lastError?.includes('403') || diag.lastError?.includes('401')) {
          return 'API ACCESS REQUIRED';
        }
        return 'DISCONNECTED';
      }
      if (diag.wsStatus === 'LIVE') return 'LIVE';
      const restIsFresh =
        diag.restStatus === 'OK' &&
        liveCount > 0 &&
        diag.lastRestSyncMs !== null &&
        Date.now() - diag.lastRestSyncMs < 90_000;
      if (restIsFresh) return 'REST';
      if (diag.wsStatus === 'RECONNECTING') return 'RECONNECTING';
      if (diag.restStatus === 'OK' && liveCount > 0) return 'REST';
      return diag.wsStatus;
    };

    const items: AssetFeedStatus[] = [];

    for (const asset of assetsToShow) {
      const dSymbols = deltaContracts.filter((c) => c.asset === asset).map((c) => c.symbol);
      const bSymbols = bybitContracts.filter((c) => c.asset === asset).map((c) => c.symbol);

      if (dSymbols.length > 0) {
        let deltaLive = 0;
        let deltaLatest = 0;
        for (const s of dSymbols) {
          const q = deltaQuotes.get(s);
          if (q && (q.bid !== null || q.ask !== null)) {
            deltaLive += 1;
            if (q.updatedAtMs > deltaLatest) deltaLatest = q.updatedAtMs;
          }
        }
        items.push({
          exchange: 'delta',
          asset,
          contractCount: dSymbols.length,
          liveQuotesCount: deltaLive,
          status: resolveAssetStatus(deltaDiag, deltaLive, true),
          lastUpdateMs: deltaLatest || deltaDiag.lastWsMessageMs || deltaDiag.lastRestSyncMs,
          errorMessage: deltaDiag.lastError ?? undefined,
        });
      }

      if (bSymbols.length > 0) {
        let bybitLive = 0;
        let bybitLatest = 0;
        for (const s of bSymbols) {
          const q = bybitQuotes.get(s);
          if (q && (q.bid !== null || q.ask !== null)) {
            bybitLive += 1;
            if (q.updatedAtMs > bybitLatest) bybitLatest = q.updatedAtMs;
          }
        }
        items.push({
          exchange: 'bybit',
          asset,
          contractCount: bSymbols.length,
          liveQuotesCount: bybitLive,
          status: resolveAssetStatus(bybitDiag, bybitLive, true),
          lastUpdateMs: bybitLatest || bybitDiag.lastWsMessageMs || bybitDiag.lastRestSyncMs,
          errorMessage: bybitDiag.lastError ?? undefined,
        });
      }
    }

    const bothLive = deltaDiag.wsStatus === 'LIVE' && bybitDiag.wsStatus === 'LIVE';
    const anyLive = deltaDiag.wsStatus === 'LIVE' || bybitDiag.wsStatus === 'LIVE';
    const lastUpdatedMs = Math.max(
      deltaDiag.lastWsMessageMs ?? 0,
      bybitDiag.lastWsMessageMs ?? 0,
      deltaDiag.lastRestSyncMs ?? 0,
      bybitDiag.lastRestSyncMs ?? 0,
    );

    return {
      items,
      bothLive,
      anyLive,
      lastUpdatedMs: lastUpdatedMs || null,
    };
  }, [
    selectedAssets,
    deltaContracts,
    bybitContracts,
    deltaQuotes,
    bybitQuotes,
    deltaDiag,
    bybitDiag,
    deltaAssetsAll,
    bybitAssetsAll,
  ]);
}
