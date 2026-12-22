import { SlidersHorizontal, Activity, RefreshCw } from 'lucide-react';
import type { FeeConfig } from '../types/market';

interface DashboardHeaderProps {
  feeConfig: FeeConfig;
  isRefreshing: boolean;
  onRefresh: () => void;
  onOpenFees: () => void;
  onOpenDiagnostics: () => void;
  unmatchedCount: number;
  hasApiError: boolean;
}

export function DashboardHeader({
  feeConfig,
  isRefreshing,
  onRefresh,
  onOpenFees,
  onOpenDiagnostics,
  unmatchedCount,
  hasApiError,
}: DashboardHeaderProps) {
  return (
    <header className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-[19px] font-bold leading-tight tracking-tight text-[#E5E7EB] whitespace-nowrap truncate">
          Options Cross Scanner
        </h1>
        <p className="text-[12px] leading-tight text-[#9CA3AF] whitespace-nowrap truncate">
          Delta Exchange India vs Bybit
        </p>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onRefresh}
          title="Refresh REST snapshots now"
          className="inline-flex h-7 items-center gap-1 rounded bg-[#171B21] px-2.5 text-[11px] font-medium text-[#E5E7EB] border border-white/10 hover:bg-[#1F252E] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#527BFF]"
        >
          <RefreshCw className={`h-3 w-3 text-[#9CA3AF] ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>

        <button
          type="button"
          onClick={onOpenFees}
          className="inline-flex h-7 items-center gap-1 rounded bg-[#171B21] px-2.5 text-[11px] font-medium text-[#E5E7EB] border border-white/10 hover:bg-[#1F252E] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#527BFF]"
        >
          <SlidersHorizontal className="h-3 w-3 text-[#9CA3AF]" />
          <span>{feeConfig.enabled ? 'Fees: On' : 'Fees: N/A'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenDiagnostics}
          className={`inline-flex h-7 items-center gap-1 rounded bg-[#171B21] px-2.5 text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#527BFF] ${
            hasApiError
              ? 'border-[#EF5350]/50 text-[#EF5350] hover:bg-[#351B20]'
              : 'border-white/10 text-[#E5E7EB] hover:bg-[#1F252E]'
          }`}
        >
          <Activity className="h-3 w-3" />
          <span>Diagnostics{unmatchedCount > 0 ? ` (${unmatchedCount})` : ''}</span>
        </button>
      </div>
    </header>
  );
}
