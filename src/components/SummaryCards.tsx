import type { FeeConfig } from '../types/market';
import { formatIstTime } from '../hooks/useExchangeStatus';

interface SummaryCardsProps {
  matchedContracts: number;
  bybitDearerCount: number;
  rowsShown: number;
  bestNetEdgeUsd: number | null;
  bestGrossEdgeUsd: number | null;
  feeConfig: FeeConfig;
  nextRefreshSec: number;
  isLiveWs: boolean;
  hasAnyError: boolean;
  lastUpdateMs: number | null;
  paused: boolean;
}

function fmtUsd(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return 'N/A';
  const sign = val > 0 ? '+' : '';
  return `${sign}$${val.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function SummaryCards({
  matchedContracts,
  bybitDearerCount,
  rowsShown,
  bestNetEdgeUsd,
  bestGrossEdgeUsd,
  feeConfig,
  nextRefreshSec,
  isLiveWs,
  hasAnyError,
  lastUpdateMs,
  paused,
}: SummaryCardsProps) {
  const cardClass =
    'flex flex-col justify-between rounded bg-[#171B21] border border-white/[0.06] px-3.5 py-2 min-w-0';
  const titleClass = 'text-[11px] font-medium text-[#9CA3AF] truncate';
  const valueClass =
    'mt-1 font-mono text-[19px] font-semibold leading-none tabular-nums text-[#E5E7EB] truncate';

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
      {/* 1. Matched contracts */}
      <div className={cardClass}>
        <div className={titleClass}>Matched contracts</div>
        <div className={valueClass}>{matchedContracts.toLocaleString('en-US')}</div>
      </div>

      {/* 2. Bybit dearer than Delta */}
      <div className={cardClass}>
        <div className={titleClass}>Bybit dearer than Delta</div>
        <div className={`${valueClass} ${bybitDearerCount > 0 ? 'text-[#36C77A]' : 'text-[#E5E7EB]'}`}>
          {bybitDearerCount.toLocaleString('en-US')}
        </div>
      </div>

      {/* 3. Rows shown */}
      <div className={cardClass}>
        <div className={titleClass}>Rows shown</div>
        <div className={valueClass}>{rowsShown.toLocaleString('en-US')}</div>
      </div>

      {/* 4. Best net edge */}
      <div className={cardClass}>
        <div className={titleClass}>Best net edge</div>
        {feeConfig.enabled ? (
          <div
            className={`${valueClass} ${
              bestNetEdgeUsd !== null && bestNetEdgeUsd > 0
                ? 'text-[#36C77A]'
                : bestNetEdgeUsd !== null && bestNetEdgeUsd < 0
                  ? 'text-[#EF5350]'
                  : 'text-[#E5E7EB]'
            }`}
          >
            {fmtUsd(bestNetEdgeUsd)}
          </div>
        ) : (
          <div className="mt-1 flex items-baseline justify-between gap-2 min-w-0">
            <span className="font-mono text-[19px] font-semibold leading-none text-[#9CA3AF]">
              N/A
            </span>
            <span className="font-mono text-[10px] tabular-nums text-[#9CA3AF] truncate">
              Gross: {bestGrossEdgeUsd !== null ? fmtUsd(bestGrossEdgeUsd) : '—'}
            </span>
          </div>
        )}
      </div>

      {/* 5. Next refresh */}
      <div className={`${cardClass} col-span-2 sm:col-span-1`}>
        <div className={titleClass}>Next refresh</div>
        <div className="mt-1 flex items-baseline justify-between gap-2 min-w-0">
          <span className="font-mono text-[19px] font-semibold leading-none tabular-nums text-[#E5E7EB]">
            {paused ? 'PAUSED' : `${nextRefreshSec}s`}
          </span>
          <span
            className={`font-mono text-[10px] font-semibold whitespace-nowrap ${
              paused
                ? 'text-[#9CA3AF]'
                : isLiveWs
                  ? 'text-[#36C77A]'
                  : hasAnyError
                    ? 'text-[#EF5350]'
                    : 'text-amber-400'
            }`}
            title={lastUpdateMs ? `Last update: ${formatIstTime(lastUpdateMs)}` : undefined}
          >
            {paused ? 'FROZEN' : isLiveWs ? 'LIVE' : hasAnyError ? 'ERROR' : 'REST'}
          </span>
        </div>
      </div>
    </div>
  );
}
