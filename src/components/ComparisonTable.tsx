import { Fragment } from 'react';
import { ArrowDown, ArrowUp, ChevronRight } from 'lucide-react';
import type { MatchMode } from '../types/market';
import type { ComputedOpportunity, FilterState } from '../types/opportunity';
import type { PriceFlash } from '../hooks/useLiveMarketData';
import { OpportunityDetails } from './OpportunityDetails';

interface ComparisonTableProps {
  rows: ComputedOpportunity[];
  filters: FilterState;
  onColumnSort: (key: NonNullable<FilterState['columnSort']>['key']) => void;
  flashes: Map<string, PriceFlash>;
  expandedKey: string | null;
  onToggleExpand: (pairKey: string | null, bybitSymbol: string | null) => void;
  isLoading: boolean;
  matchMode: MatchMode;
  onSwitchMatchMode: (mode: MatchMode) => void;
  unmatchedOffsetCount: number;
}

function fmtPrice(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtStrike(val: number): string {
  return val.toLocaleString('en-US', {
    maximumFractionDigits: val < 10 ? 4 : 2,
  });
}

type SortKey = NonNullable<FilterState['columnSort']>['key'];

const COLUMNS: Array<{
  key: SortKey;
  label: string;
  align: 'left' | 'right' | 'center';
  width: string;
}> = [
  { key: 'asset', label: 'Asset', align: 'left', width: '7.5%' },
  { key: 'expiry', label: 'Expiry', align: 'left', width: '10.5%' },
  { key: 'strike', label: 'Strike', align: 'right', width: '8.5%' },
  { key: 'type', label: 'C/P', align: 'center', width: '5.5%' },
  { key: 'deltaBid', label: 'Delta bid', align: 'right', width: '8.5%' },
  { key: 'deltaAsk', label: 'Delta ask', align: 'right', width: '8.5%' },
  { key: 'bybitBid', label: 'Bybit bid', align: 'right', width: '8.5%' },
  { key: 'bybitAsk', label: 'Bybit ask', align: 'right', width: '8.5%' },
  { key: 'buyOn', label: 'Buy on', align: 'center', width: '7%' },
  { key: 'diffUsd', label: 'Diff $', align: 'right', width: '9%' },
  { key: 'diffPct', label: 'Diff %', align: 'right', width: '9%' },
  { key: 'net', label: 'Net', align: 'right', width: '9%' },
];

export function ComparisonTable({
  rows,
  filters,
  onColumnSort,
  flashes,
  expandedKey,
  onToggleExpand,
  isLoading,
  matchMode,
  onSwitchMatchMode,
  unmatchedOffsetCount,
}: ComparisonTableProps) {
  const getFlashClass = (dir?: 'up' | 'down') =>
    dir === 'up' ? 'cell-flash-up' : dir === 'down' ? 'cell-flash-down' : '';

  return (
    <div className="flex-1 min-h-0 flex flex-col rounded border border-white/[0.08] bg-[#0B0E11] overflow-hidden">
      <div className="flex-1 overflow-auto max-h-[calc(100vh-205px)] min-h-[340px]">
        <table className="w-full min-w-[1040px] table-fixed border-collapse text-[12px]">
          <colgroup>
            {COLUMNS.map((col) => (
              <col key={col.key} style={{ width: col.width }} />
            ))}
          </colgroup>
          <thead className="sticky top-0 z-20 bg-[#191E24]">
            <tr className="border-b border-white/10">
              {COLUMNS.map((col) => {
                const isSorted = filters.columnSort?.key === col.key;
                const sortDir = isSorted ? filters.columnSort?.dir : null;
                return (
                  <th
                    key={col.key}
                    className={`select-none px-2.5 py-2 text-[11px] font-semibold text-[#9CA3AF] whitespace-nowrap ${
                      col.align === 'right'
                        ? 'text-right'
                        : col.align === 'center'
                          ? 'text-center'
                          : 'text-left'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onColumnSort(col.key)}
                      className={`inline-flex items-center gap-1 hover:text-[#E5E7EB] transition-colors cursor-pointer ${
                        col.align === 'right' ? 'flex-row-reverse' : ''
                      }`}
                    >
                      <span>{col.label}</span>
                      {sortDir === 'asc' && <ArrowUp className="h-3 w-3 text-[#527BFF]" />}
                      {sortDir === 'desc' && <ArrowDown className="h-3 w-3 text-[#527BFF]" />}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-white/[0.04]">
            {isLoading && rows.length === 0 ? (
              Array.from({ length: 12 }).map((_, i) => (
                <tr key={i} className="h-[31px] bg-[#0E1217]">
                  <td colSpan={12} className="px-3">
                    <div className="h-3 w-full rounded bg-white/[0.04] animate-pulse" />
                  </td>
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={12} className="px-6 py-14 text-center text-[13px] text-[#9CA3AF]">
                  {matchMode === 'exact_timestamp' && unmatchedOffsetCount > 0 ? (
                    <div className="mx-auto max-w-xl space-y-2.5">
                      <div className="font-semibold text-[#E5E7EB]">
                        0 exact-timestamp matches found between Delta Exchange India and Bybit.
                      </div>
                      <p className="text-[12px] leading-relaxed text-[#9CA3AF]">
                        Live contracts loaded from both exchanges, but their settlement timestamps differ:
                        Delta settles BTC/ETH at <span className="font-mono text-[#E5E7EB]">12:00 UTC</span> (XAUT at <span className="font-mono text-[#E5E7EB]">16:00 UTC</span>)
                        while Bybit settles at <span className="font-mono text-[#E5E7EB]">08:00 UTC</span> ({unmatchedOffsetCount} pairs have a +4h/+8h offset).
                      </p>
                      <button
                        type="button"
                        onClick={() => onSwitchMatchMode('same_date')}
                        className="mt-1 inline-flex items-center rounded bg-[#171B21] border border-white/15 px-3 py-1.5 text-[12px] font-medium text-[#E5E7EB] hover:bg-[#1F252E] cursor-pointer"
                      >
                        Show Same UTC Date comparison (labels +4h/+8h offset)
                      </button>
                    </div>
                  ) : (
                    <div>
                      <div className="font-medium text-[#E5E7EB]">
                        No matching option contracts found for current filters.
                      </div>
                      <div className="mt-1 text-[12px]">
                        Lower Min diff / Min price or check Diagnostics for feed status.
                      </div>
                    </div>
                  )}
                </td>
              </tr>
            ) : (
              rows.map((op) => {
                const isPositiveDiff = op.diffUsd !== null && op.diffUsd > 0;
                const isNegativeNet = op.netUsd !== null && op.netUsd < 0;
                const isActionablePositive =
                  isPositiveDiff &&
                  !op.isStale &&
                  op.isExecutable &&
                  (!op.feeBreakdown.available || !isNegativeNet);
                const isExpanded = expandedKey === op.pair.pairKey;

                const dFlash = flashes.get(op.pair.delta.symbol);
                const bFlash = flashes.get(op.pair.bybit.symbol);

                // Strictly never highlight stale or non-profitable rows as green opportunities
                let rowBg = 'bg-[#0E1217] hover:bg-[#171C24]';
                if (op.isStale) {
                  rowBg = 'bg-[#0E1217] opacity-65 hover:opacity-90';
                } else if (isActionablePositive) {
                  rowBg = 'bg-[#142F25] hover:bg-[#193B2E]';
                } else if (isNegativeNet) {
                  rowBg = 'bg-[#351B20]/65 hover:bg-[#412127]/75';
                }

                const offsetHours = !op.pair.exactExpiryMatch
                  ? `${op.pair.expiryOffsetMinutes > 0 ? '+' : ''}${(op.pair.expiryOffsetMinutes / 60).toFixed(0)}h`
                  : null;

                const buyAskStr = fmtPrice(op.deltaQuote?.ask);
                const sellBidStr = fmtPrice(op.bybitQuote?.bid);
                const rowTitle = op.isStale
                  ? 'STALE DATA — not highlighted as an executable opportunity. Click for details.'
                  : isPositiveDiff
                    ? `Buy Delta Ask ($${buyAskStr}) → Short Bybit Bid ($${sellBidStr}) · +${op.diffPct?.toFixed(2)}% ahead · Click for details`
                    : `Buy Delta Ask ($${buyAskStr}) → Short Bybit Bid ($${sellBidStr}) · Bybit Bid ≤ Delta Ask (no edge) · Click for details`;

                return (
                  <Fragment key={op.pair.pairKey}>
                    <tr
                      onClick={() =>
                        onToggleExpand(
                          isExpanded ? null : op.pair.pairKey,
                          isExpanded ? null : op.pair.bybit.symbol,
                        )
                      }
                      title={rowTitle}
                      className={`${rowBg} transition-colors cursor-pointer h-[31px]`}
                    >
                      {/* 1. Asset */}
                      <td className="px-2.5 py-1 font-mono font-semibold text-[#E5E7EB] whitespace-nowrap truncate">
                        <span className="inline-flex items-center gap-1">
                          <ChevronRight
                            className={`h-3 w-3 text-[#9CA3AF] shrink-0 transition-transform ${
                              isExpanded ? 'rotate-90 text-[#E5E7EB]' : ''
                            }`}
                          />
                          <span>{op.pair.asset}</span>
                        </span>
                      </td>

                      {/* 2. Expiry */}
                      <td
                        className="px-2.5 py-1 font-mono text-[#D1D5DB] whitespace-nowrap tabular-nums truncate"
                        title={`Delta: ${op.pair.delta.expiryIso} | Bybit: ${op.pair.bybit.expiryIso}`}
                      >
                        {op.pair.expiryDateKey}
                        {offsetHours && (
                          <span className="ml-1 text-[10px] text-amber-400/90" title="Settlement timestamp offset">
                            {offsetHours}
                          </span>
                        )}
                      </td>

                      {/* 3. Strike */}
                      <td className="px-2.5 py-1 text-right font-mono text-[#E5E7EB] whitespace-nowrap tabular-nums">
                        {fmtStrike(op.pair.strike)}
                      </td>

                      {/* 4. C/P */}
                      <td
                        className={`px-2.5 py-1 text-center font-medium whitespace-nowrap ${
                          op.pair.optionType === 'Call' ? 'text-[#36C77A]' : 'text-[#EF5350]'
                        }`}
                      >
                        {op.pair.optionType}
                      </td>

                      {/* 5. Delta bid */}
                      <td
                        className={`px-2.5 py-1 text-right font-mono text-[#E5E7EB] whitespace-nowrap tabular-nums ${getFlashClass(
                          dFlash?.deltaBid,
                        )}`}
                      >
                        {fmtPrice(op.deltaQuote?.bid)}
                      </td>

                      {/* 6. Delta ask (BUY price) */}
                      <td
                        className={`px-2.5 py-1 text-right font-mono text-[#E5E7EB] whitespace-nowrap tabular-nums ${getFlashClass(
                          dFlash?.deltaAsk,
                        )}`}
                      >
                        {fmtPrice(op.deltaQuote?.ask)}
                      </td>

                      {/* 7. Bybit bid (SHORT/SELL price) */}
                      <td
                        className={`px-2.5 py-1 text-right font-mono text-[#E5E7EB] whitespace-nowrap tabular-nums ${getFlashClass(
                          bFlash?.bybitBid,
                        )}`}
                      >
                        {fmtPrice(op.bybitQuote?.bid)}
                      </td>

                      {/* 8. Bybit ask */}
                      <td
                        className={`px-2.5 py-1 text-right font-mono text-[#E5E7EB] whitespace-nowrap tabular-nums ${getFlashClass(
                          bFlash?.bybitAsk,
                        )}`}
                      >
                        {fmtPrice(op.bybitQuote?.ask)}
                      </td>

                      {/* 9. Buy on (fixed: Delta; Short on Bybit) */}
                      <td
                        className="px-2.5 py-1 text-center font-medium text-[#E5E7EB] whitespace-nowrap"
                        title="Buy on Delta (Ask) · Short on Bybit (Bid)"
                      >
                        {op.isStale ? (
                          <span className="text-[10px] font-mono text-amber-400">STALE</span>
                        ) : op.buyOn === 'delta' ? (
                          'Delta'
                        ) : (
                          '—'
                        )}
                      </td>

                      {/* 10. Diff $ (shown ONLY when Bybit Bid > Delta Ask) */}
                      <td
                        className={`px-2.5 py-1 text-right font-mono font-semibold whitespace-nowrap tabular-nums ${
                          op.isStale || !isPositiveDiff
                            ? 'text-[#9CA3AF] font-normal'
                            : 'text-[#36C77A]'
                        }`}
                      >
                        {!op.isStale && isPositiveDiff && op.diffUsd !== null
                          ? fmtPrice(op.diffUsd)
                          : '—'}
                      </td>

                      {/* 11. Diff % (shown ONLY when Bybit Bid > Delta Ask; double = 100.00%) */}
                      <td
                        className={`px-2.5 py-1 text-right font-mono font-semibold whitespace-nowrap tabular-nums ${
                          op.isStale || !isPositiveDiff
                            ? 'text-[#9CA3AF] font-normal'
                            : 'text-[#36C77A]'
                        }`}
                      >
                        {!op.isStale && isPositiveDiff && op.diffPct !== null
                          ? `${op.diffPct.toFixed(2)}%`
                          : '—'}
                      </td>

                      {/* 12. Net */}
                      <td
                        className={`px-2.5 py-1 text-right font-mono font-semibold whitespace-nowrap tabular-nums ${
                          op.netUsd === null || op.isStale
                            ? 'text-[#9CA3AF] font-normal'
                            : op.netUsd > 0
                              ? 'text-[#36C77A]'
                              : op.netUsd < 0
                                ? 'text-[#EF5350]'
                                : 'text-[#E5E7EB]'
                        }`}
                      >
                        {op.netUsd === null || op.isStale ? 'N/A' : fmtPrice(op.netUsd)}
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr>
                        <td colSpan={12} className="p-0">
                          <OpportunityDetails op={op} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
