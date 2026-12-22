import { X } from 'lucide-react';
import type { FeeConfig } from '../types/market';

interface FeeSettingsModalProps {
  open: boolean;
  onClose: () => void;
  feeConfig: FeeConfig;
  onChange: (next: FeeConfig) => void;
}

export function FeeSettingsModal({ open, onClose, feeConfig, onChange }: FeeSettingsModalProps) {
  if (!open) return null;

  const pct = (frac: number) => Number((frac * 100).toFixed(4));
  const fromPct = (val: string) => Math.max(0, (Number(val) || 0) / 100);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded bg-[#171B21] border border-white/15 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-white/10">
          <h2 className="text-[15px] font-semibold text-[#E5E7EB]">
            Fee &amp; Conversion Schedule
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-[#9CA3AF] hover:text-[#E5E7EB] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-[12px]">
          <p className="text-[#9CA3AF] leading-relaxed">
            By default, Net Edge displays <span className="font-mono text-[#E5E7EB]">N/A</span> so no unverified fees are ever invented.
            Enable calculation below using your actual account tier rates from Delta Exchange India and Bybit.
          </p>

          <label className="flex items-center gap-2.5 cursor-pointer select-none rounded bg-[#0B0E11] px-3 py-2.5 border border-white/10">
            <input
              type="checkbox"
              checked={feeConfig.enabled}
              onChange={(e) => onChange({ ...feeConfig, enabled: e.target.checked })}
              className="h-4 w-4 accent-[#527BFF]"
            />
            <span className="font-medium text-[#E5E7EB]">
              Enable Net Edge calculation with my rates below
            </span>
          </label>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-[11px] text-[#9CA3AF]">Order type label</label>
              <select
                value={feeConfig.orderType}
                onChange={(e) =>
                  onChange({ ...feeConfig, orderType: e.target.value as 'taker' | 'maker' })
                }
                className="h-8 rounded bg-[#0B0E11] border border-white/10 px-2 text-[#E5E7EB]"
              >
                <option value="taker">Taker</option>
                <option value="maker">Maker</option>
              </select>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] text-[#9CA3AF]">USD/USDT conv. ($/unit)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={feeConfig.fxConversionCostUsd}
                onChange={(e) =>
                  onChange({
                    ...feeConfig,
                    fxConversionCostUsd: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="h-8 rounded bg-[#0B0E11] border border-white/10 px-2 font-mono tabular-nums text-[#E5E7EB]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] text-[#9CA3AF]">Delta notional fee (%)</label>
              <input
                type="number"
                step="0.005"
                min="0"
                value={pct(feeConfig.deltaRate)}
                onChange={(e) => onChange({ ...feeConfig, deltaRate: fromPct(e.target.value) })}
                className="h-8 rounded bg-[#0B0E11] border border-white/10 px-2 font-mono tabular-nums text-[#E5E7EB]"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] text-[#9CA3AF]">Delta premium cap (%)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                value={pct(feeConfig.deltaPremiumCap)}
                onChange={(e) =>
                  onChange({ ...feeConfig, deltaPremiumCap: fromPct(e.target.value) })
                }
                className="h-8 rounded bg-[#0B0E11] border border-white/10 px-2 font-mono tabular-nums text-[#E5E7EB]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[11px] text-[#9CA3AF]">Bybit notional fee (%)</label>
              <input
                type="number"
                step="0.005"
                min="0"
                value={pct(feeConfig.bybitRate)}
                onChange={(e) => onChange({ ...feeConfig, bybitRate: fromPct(e.target.value) })}
                className="h-8 rounded bg-[#0B0E11] border border-white/10 px-2 font-mono tabular-nums text-[#E5E7EB]"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-[11px] text-[#9CA3AF]">Bybit premium cap (%)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                value={pct(feeConfig.bybitPremiumCap)}
                onChange={(e) =>
                  onChange({ ...feeConfig, bybitPremiumCap: fromPct(e.target.value) })
                }
                className="h-8 rounded bg-[#0B0E11] border border-white/10 px-2 font-mono tabular-nums text-[#E5E7EB]"
              />
            </div>
          </div>

          <div className="rounded bg-[#0B0E11] border border-white/[0.06] px-3 py-2 text-[11px] text-[#9CA3AF]">
            Formula per leg: <span className="font-mono text-[#E5E7EB]">min(rate × spotPrice, premiumCap × optionPremium)</span>.
            Delta API metadata pre-fills <span className="font-mono">0.01%</span> / <span className="font-mono">3.5%</span> cap; verify Bybit fee tier before enabling.
          </div>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-[#527BFF] px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-[#4169E8] cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
