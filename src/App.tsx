/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from 'react';
import type { FeeConfig, MatchMode } from './types/market';
import type { FilterState } from './types/opportunity';
import { filterAndSortOpportunities } from './engine/opportunityFilter';
import { useLiveMarketData } from './hooks/useLiveMarketData';
import { useExchangeStatus } from './hooks/useExchangeStatus';
import { DashboardHeader } from './components/DashboardHeader';
import { FilterBar } from './components/FilterBar';
import { SummaryCards } from './components/SummaryCards';
import { ExchangeStatus } from './components/ExchangeStatus';
import { ComparisonTable } from './components/ComparisonTable';
import { FeeSettingsModal } from './components/FeeSettingsModal';
import { DiagnosticsModal } from './components/DiagnosticsModal';

const FEE_STORAGE_KEY = 'ocs_fee_config_v1';

const DEFAULT_FEE_CONFIG: FeeConfig = {
  enabled: false, // Unverified until user explicitly enables their fee tier
  deltaRate: 0.0001, // Observed from Delta /v2/products taker_commission_rate
  deltaPremiumCap: 0.035, // Observed from Delta product_specs.premium_commission_rate
  bybitRate: 0.0003,
  bybitPremiumCap: 0.125,
  fxConversionCostUsd: 0,
  orderType: 'taker',
};

const INITIAL_FILTERS: FilterState = {
  assets: [],
  expiryDates: [],
  expiryBucket: 'all',
  type: 'all',
  sort: 'diff_usd_desc',
  minDiffUsd: 0,
  minDiffPct: 0,
  minPriceUsd: 0,
  direction: 'delta_cheaper',
  columnSort: null,
};

function loadFeeConfig(): FeeConfig {
  try {
    const raw = localStorage.getItem(FEE_STORAGE_KEY);
    if (!raw) return DEFAULT_FEE_CONFIG;
    const parsed = JSON.parse(raw) as Partial<FeeConfig>;
    return {
      ...DEFAULT_FEE_CONFIG,
      ...parsed,
      enabled: Boolean(parsed.enabled),
    };
  } catch {
    return DEFAULT_FEE_CONFIG;
  }
}

export default function App() {
  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  const [matchMode, setMatchMode] = useState<MatchMode>('exact_timestamp');
  const [paused, setPaused] = useState(false);
  const [feeConfig, setFeeConfig] = useState<FeeConfig>(loadFeeConfig);
  const [feesOpen, setFeesOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [expanded, setExpanded] = useState<{ pairKey: string | null; bybitSymbol: string | null }>({
    pairKey: null,
    bybitSymbol: null,
  });

  useEffect(() => {
    try {
      localStorage.setItem(FEE_STORAGE_KEY, JSON.stringify(feeConfig));
    } catch {
      // ignore storage errors
    }
  }, [feeConfig]);

  const {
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
  } = useLiveMarketData(
    matchMode,
    filters.assets,
    filters.direction,
    feeConfig,
    paused,
    expanded.bybitSymbol,
  );

  // Filtered + sorted rows for the comparison table
  const visibleRows = useMemo(
    () => filterAndSortOpportunities(opportunities, filters),
    [opportunities, filters],
  );

  // Summary metrics calculated from real live opportunity snapshots
  const summaryStats = useMemo(() => {
    let bybitDearerCount = 0;
    let bestGrossEdgeUsd: number | null = null;
    let bestNetEdgeUsd: number | null = null;

    for (const op of opportunities) {
      if (op.isStale) continue;
      if (op.dirA && op.dirA.grossDiffUsd > 0 && op.isExecutable) {
        bybitDearerCount += 1;
      }
      if (op.diffUsd !== null && op.isExecutable) {
        if (bestGrossEdgeUsd === null || op.diffUsd > bestGrossEdgeUsd) {
          bestGrossEdgeUsd = op.diffUsd;
        }
      }
      if (op.netUsd !== null && op.isExecutable) {
        if (bestNetEdgeUsd === null || op.netUsd > bestNetEdgeUsd) {
          bestNetEdgeUsd = op.netUsd;
        }
      }
    }

    return {
      bybitDearerCount,
      bestGrossEdgeUsd,
      bestNetEdgeUsd,
    };
  }, [opportunities]);

  const unmatchedOffsetCount = useMemo(
    () =>
      matchResult.unmatched.filter((u) => u.reason.includes('Expiry timestamp offset')).length,
    [matchResult.unmatched],
  );

  const exchangeStatus = useExchangeStatus(
    filters.assets.length > 0
      ? filters.assets
      : [
          ...new Set([
            ...matchResult.mutuallySupportedAssets,
            ...matchResult.deltaOnlyAssets,
            ...matchResult.bybitOnlyAssets,
          ]),
        ],
    deltaContracts,
    bybitContracts,
    displayDeltaQuotes,
    displayBybitQuotes,
    deltaDiag,
    bybitDiag,
    deltaDiag.supportedAssets,
    bybitDiag.supportedAssets,
  );

  const hasOffsetContracts = useMemo(
    () => matchResult.matchedPairs.some((p) => !p.exactExpiryMatch),
    [matchResult.matchedPairs],
  );

  const handleColumnSort = (key: NonNullable<FilterState['columnSort']>['key']) => {
    setFilters((prev) => {
      if (prev.columnSort?.key === key) {
        return {
          ...prev,
          columnSort: { key, dir: prev.columnSort.dir === 'desc' ? 'asc' : 'desc' },
        };
      }
      const defaultAsc = key === 'asset' || key === 'expiry' || key === 'strike' || key === 'type' || key === 'buyOn';
      return {
        ...prev,
        columnSort: { key, dir: defaultAsc ? 'asc' : 'desc' },
      };
    });
  };

  const hasApiError = deltaDiag.restStatus === 'ERROR' || bybitDiag.restStatus === 'ERROR';

  return (
    <div className="min-h-screen w-full bg-[#0B0E11] text-[#E5E7EB] flex flex-col">
      <main className="flex-1 flex flex-col gap-2 w-full px-3 py-2.5 sm:px-4 max-w-full">
        {/* 1. TITLE & SUBTITLE */}
        <DashboardHeader
          feeConfig={feeConfig}
          isRefreshing={isInitializing}
          onRefresh={manualRefresh}
          onOpenFees={() => setFeesOpen(true)}
          onOpenDiagnostics={() => setDiagnosticsOpen(true)}
          unmatchedCount={matchResult.unmatched.length}
          hasApiError={hasApiError}
        />

        {/* 2. HORIZONTAL FILTER BAR */}
        <FilterBar
          filters={filters}
          onChange={setFilters}
          availableAssets={matchResult.mutuallySupportedAssets}
          deltaOnlyAssets={matchResult.deltaOnlyAssets}
          bybitOnlyAssets={matchResult.bybitOnlyAssets}
          expiryOptions={matchResult.expiryOptions}
          paused={paused}
          onTogglePause={() => setPaused((p) => !p)}
        />

        {/* 3. FIVE SUMMARY CARDS */}
        <SummaryCards
          matchedContracts={matchResult.matchedPairs.length}
          bybitDearerCount={summaryStats.bybitDearerCount}
          rowsShown={visibleRows.length}
          bestNetEdgeUsd={summaryStats.bestNetEdgeUsd}
          bestGrossEdgeUsd={summaryStats.bestGrossEdgeUsd}
          feeConfig={feeConfig}
          nextRefreshSec={nextRefreshSec}
          isLiveWs={exchangeStatus.anyLive}
          hasAnyError={hasApiError}
          lastUpdateMs={exchangeStatus.lastUpdatedMs}
          paused={paused}
        />

        {/* 4. EXCHANGE CONNECTION STATUS LINE */}
        <ExchangeStatus
          items={exchangeStatus.items}
          lastUpdatedMs={exchangeStatus.lastUpdatedMs}
          matchMode={matchMode}
          onChangeMatchMode={setMatchMode}
          hasOffsetContracts={hasOffsetContracts}
        />

        {/* 5. API ERROR BANNER (ONLY SHOWN WHEN REAL UPSTREAM FAILS) */}
        {hasApiError && (
          <div className="rounded bg-[#351B20] border border-[#EF5350]/40 px-3 py-2 text-[12px] text-[#E5E7EB] flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong className="text-[#EF5350]">Exchange feed error:</strong>{' '}
              {deltaDiag.restStatus === 'ERROR' ? `Delta: ${deltaDiag.lastError}` : ''}
              {deltaDiag.restStatus === 'ERROR' && bybitDiag.restStatus === 'ERROR' ? ' · ' : ''}
              {bybitDiag.restStatus === 'ERROR' ? `Bybit: ${bybitDiag.lastError}` : ''}
            </span>
            <button
              type="button"
              onClick={() => setDiagnosticsOpen(true)}
              className="text-[11px] underline text-[#EF5350] hover:text-white cursor-pointer"
            >
              Open Diagnostics
            </button>
          </div>
        )}

        {/* 6. ONE LARGE COMPARISON TABLE */}
        <ComparisonTable
          rows={visibleRows}
          filters={filters}
          onColumnSort={handleColumnSort}
          flashes={flashes}
          expandedKey={expanded.pairKey}
          onToggleExpand={(pairKey, bybitSymbol) => setExpanded({ pairKey, bybitSymbol })}
          isLoading={isInitializing}
          matchMode={matchMode}
          onSwitchMatchMode={setMatchMode}
          unmatchedOffsetCount={unmatchedOffsetCount}
        />
      </main>

      <FeeSettingsModal
        open={feesOpen}
        onClose={() => setFeesOpen(false)}
        feeConfig={feeConfig}
        onChange={setFeeConfig}
      />

      <DiagnosticsModal
        open={diagnosticsOpen}
        onClose={() => setDiagnosticsOpen(false)}
        deltaDiag={deltaDiag}
        bybitDiag={bybitDiag}
        unmatched={matchResult.unmatched}
        matchedCount={matchResult.matchedPairs.length}
      />
    </div>
  );
}
