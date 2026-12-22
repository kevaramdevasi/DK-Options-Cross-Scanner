import type { AssetFeedStatus, ConnectionStatus, MatchMode } from '../types/market';
import { formatIstTime } from '../hooks/useExchangeStatus';

interface ExchangeStatusProps {
  items: AssetFeedStatus[];
  lastUpdatedMs: number | null;
  matchMode: MatchMode;
  onChangeMatchMode: (mode: MatchMode) => void;
  hasOffsetContracts: boolean;
}

function dotColor(status: ConnectionStatus): string {
  switch (status) {
    case 'LIVE':
      return 'bg-[#36C77A]';
    case 'REST':
      return 'bg-[#527BFF]';
    case 'RECONNECTING':
    case 'CONNECTING':
    case 'STALE DATA':
      return 'bg-yellow-400';
    case 'DISCONNECTED':
    case 'API ACCESS REQUIRED':
    default:
      return 'bg-[#EF5350]';
  }
}

export function ExchangeStatus({
  items,
  lastUpdatedMs,
  matchMode,
  onChangeMatchMode,
  hasOffsetContracts,
}: ExchangeStatusProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-1 text-[11px] text-[#9CA3AF]">
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 min-w-0">
        {items.length === 0 ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-yellow-400" />
            <span>Discovering live option chains…</span>
          </span>
        ) : (
          items.map((item) => (
            <span
              key={`${item.exchange}-${item.asset}`}
              className="inline-flex items-center gap-1.5 whitespace-nowrap"
              title={`${item.exchange === 'delta' ? 'Delta Exchange India' : 'Bybit'} ${item.asset}: ${item.status === 'REST' ? 'REST proxy live (direct WebSocket retrying/unavailable)' : item.status} (${item.liveQuotesCount}/${item.contractCount} quoted)${item.errorMessage ? ` — ${item.errorMessage}` : ''}`}
            >
              <span className={`h-2 w-2 rounded-full ${dotColor(item.status)} shrink-0`} />
              <span className="text-[#E5E7EB]">
                {item.exchange === 'delta' ? 'Delta' : 'Bybit'} {item.asset}:
              </span>
              <span className="font-mono tabular-nums text-[#9CA3AF]">
                {item.contractCount}
              </span>
              {item.status !== 'LIVE' && (
                <span
                  className={`text-[10px] font-mono ${
                    item.status === 'REST'
                      ? 'text-[#7C9CFF]'
                      : item.status === 'DISCONNECTED' || item.status === 'API ACCESS REQUIRED'
                        ? 'text-[#EF5350]'
                        : 'text-amber-400'
                  }`}
                >
                  {item.status === 'DISCONNECTED'
                    ? 'OFF'
                    : item.status === 'RECONNECTING'
                      ? 'RETRY'
                      : item.status}
                </span>
              )}
            </span>
          ))
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 shrink-0">
        <div
          className="inline-flex items-center gap-1 text-[11px]"
          title="Delta Exchange India BTC/ETH settle at 12:00 UTC (XAUT 16:00 UTC) while Bybit settles at 08:00 UTC"
        >
          <span className="text-[#9CA3AF]">Match:</span>
          <button
            type="button"
            onClick={() => onChangeMatchMode('exact_timestamp')}
            className={`px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer transition-colors ${
              matchMode === 'exact_timestamp'
                ? 'bg-[#527BFF]/25 text-[#E5E7EB] border border-[#527BFF]/60'
                : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            Exact UTC
          </button>
          <button
            type="button"
            onClick={() => onChangeMatchMode('same_date')}
            className={`px-1.5 py-0.5 rounded text-[10px] font-medium cursor-pointer transition-colors ${
              matchMode === 'same_date'
                ? 'bg-[#527BFF]/25 text-[#E5E7EB] border border-[#527BFF]/60'
                : 'text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            Same Date{hasOffsetContracts ? ' (+4h/+8h basis)' : ''}
          </button>
        </div>

        <span className="text-[#9CA3AF]/40" aria-hidden="true">|</span>
        <span className="font-mono tabular-nums text-[#9CA3AF] whitespace-nowrap">
          Updated: <span className="text-[#E5E7EB]">{formatIstTime(lastUpdatedMs)}</span>
        </span>
      </div>
    </div>
  );
}
