import { useState } from 'react';
import { X } from 'lucide-react';
import type { ExchangeDiagnostic } from '../types/market';
import type { UnmatchedRecord } from '../types/opportunity';
import { formatIstTime } from '../hooks/useExchangeStatus';

interface DiagnosticsModalProps {
  open: boolean;
  onClose: () => void;
  deltaDiag: ExchangeDiagnostic;
  bybitDiag: ExchangeDiagnostic;
  unmatched: UnmatchedRecord[];
  matchedCount: number;
}

export function DiagnosticsModal({
  open,
  onClose,
  deltaDiag,
  bybitDiag,
  unmatched,
  matchedCount,
}: DiagnosticsModalProps) {
  const [tab, setTab] = useState<'connections' | 'unmatched'>('connections');

  if (!open) return null;

  const renderDiagCard = (title: string, d: ExchangeDiagnostic) => (
    <div className="rounded bg-[#0B0E11] border border-white/10 p-3.5 space-y-2 text-[12px]">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-[#E5E7EB]">{title}</span>
        <span
          className={`font-mono text-[11px] font-semibold ${
            d.wsStatus === 'LIVE' && d.restStatus === 'OK'
              ? 'text-[#36C77A]'
              : d.restStatus === 'ERROR'
                ? 'text-[#EF5350]'
                : 'text-yellow-400'
          }`}
        >
          REST: {d.restStatus} · WS: {d.wsStatus}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-y-1 font-mono text-[11px]">
        <span className="text-[#9CA3AF]">REST endpoint</span>
        <span className="text-right truncate">{d.endpointRest}</span>
        <span className="text-[#9CA3AF]">WS endpoint</span>
        <span className="text-right truncate" title={d.endpointWs}>{d.endpointWs}</span>
        <span className="text-[#9CA3AF]">REST latency</span>
        <span className="text-right">{d.restLatencyMs !== null ? `${d.restLatencyMs} ms` : '—'}</span>
        <span className="text-[#9CA3AF]">Instruments loaded</span>
        <span className="text-right">{d.totalInstruments}</span>
        <span className="text-[#9CA3AF]">Supported assets</span>
        <span className="text-right">{d.supportedAssets.join(', ') || '—'}</span>
        <span className="text-[#9CA3AF]">WS topics</span>
        <span className="text-right">{d.subscribedTopics}</span>
        <span className="text-[#9CA3AF]">WS messages</span>
        <span className="text-right">{d.wsMessageCount.toLocaleString('en-US')}</span>
        <span className="text-[#9CA3AF]">WS reconnects</span>
        <span className="text-right">{d.wsReconnectCount}</span>
        <span className="text-[#9CA3AF]">Last REST sync</span>
        <span className="text-right">{formatIstTime(d.lastRestSyncMs)}</span>
        <span className="text-[#9CA3AF]">Last WS tick</span>
        <span className="text-right">{formatIstTime(d.lastWsMessageMs)}</span>
      </div>
      {d.lastError && (
        <div className="mt-2 rounded bg-[#351B20] border border-[#EF5350]/40 px-2.5 py-1.5 text-[11px] text-[#EF5350]">
          {d.lastError}
        </div>
      )}
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded bg-[#171B21] border border-white/15 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div>
            <h2 className="text-[15px] font-semibold text-[#E5E7EB]">
              API Diagnostics &amp; Unmatched Contracts
            </h2>
            <p className="text-[11px] text-[#9CA3AF]">
              Matched: {matchedCount} · Unmatched / excluded sample: {unmatched.length}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#9CA3AF] hover:text-[#E5E7EB] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center gap-2 px-5 pt-3 border-b border-white/10">
          <button
            type="button"
            onClick={() => setTab('connections')}
            className={`px-3 py-2 text-[12px] font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'connections'
                ? 'border-[#527BFF] text-[#E5E7EB]'
                : 'border-transparent text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            API Connection Health
          </button>
          <button
            type="button"
            onClick={() => setTab('unmatched')}
            className={`px-3 py-2 text-[12px] font-medium border-b-2 transition-colors cursor-pointer ${
              tab === 'unmatched'
                ? 'border-[#527BFF] text-[#E5E7EB]'
                : 'border-transparent text-[#9CA3AF] hover:text-[#E5E7EB]'
            }`}
          >
            Unmatched Contracts ({unmatched.length})
          </button>
        </div>

        <div className="flex-1 overflow-auto p-5">
          {tab === 'connections' ? (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {renderDiagCard('Delta Exchange India', deltaDiag)}
              {renderDiagCard('Bybit V5 Options', bybitDiag)}
            </div>
          ) : unmatched.length === 0 ? (
            <div className="py-10 text-center text-[12px] text-[#9CA3AF]">
              All discovered contracts matched cleanly.
            </div>
          ) : (
            <div className="overflow-x-auto rounded border border-white/10">
              <table className="w-full border-collapse text-[11px]">
                <thead className="bg-[#191E24] text-[#9CA3AF]">
                  <tr>
                    <th className="px-2.5 py-2 text-left">Exchange</th>
                    <th className="px-2.5 py-2 text-left">Symbol</th>
                    <th className="px-2.5 py-2 text-left">Expiry (UTC)</th>
                    <th className="px-2.5 py-2 text-right">Strike</th>
                    <th className="px-2.5 py-2 text-left">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] font-mono">
                  {unmatched.slice(0, 200).map((u, idx) => (
                    <tr key={`${u.exchange}-${u.symbol}-${idx}`} className="bg-[#0B0E11]">
                      <td className="px-2.5 py-1.5 capitalize">{u.exchange}</td>
                      <td className="px-2.5 py-1.5">{u.symbol}</td>
                      <td className="px-2.5 py-1.5">{u.expiryIso.slice(0, 16).replace('T', ' ')}Z</td>
                      <td className="px-2.5 py-1.5 text-right">{u.strike}</td>
                      <td className="px-2.5 py-1.5 font-sans text-[#9CA3AF]">{u.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
