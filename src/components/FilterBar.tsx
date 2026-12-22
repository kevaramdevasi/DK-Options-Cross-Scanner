import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Pause, Play, Check } from 'lucide-react';
import type { ExpiryBucket, ExpiryOption } from '../types/contract';
import type { FilterState, SortOption, TypeFilter } from '../types/opportunity';

interface FilterBarProps {
  filters: FilterState;
  onChange: (next: FilterState) => void;
  availableAssets: string[];
  deltaOnlyAssets?: string[];
  bybitOnlyAssets?: string[];
  expiryOptions: ExpiryOption[];
  paused: boolean;
  onTogglePause: () => void;
}

interface MenuPosition {
  top: number;
  left: number;
}

export function FilterBar({
  filters,
  onChange,
  availableAssets,
  deltaOnlyAssets = [],
  bybitOnlyAssets = [],
  expiryOptions,
  paused,
  onTogglePause,
}: FilterBarProps) {
  const [assetOpen, setAssetOpen] = useState(false);
  const [expiryOpen, setExpiryOpen] = useState(false);
  const [assetPos, setAssetPos] = useState<MenuPosition>({ top: 0, left: 0 });
  const [expiryPos, setExpiryPos] = useState<MenuPosition>({ top: 0, left: 0 });

  const assetBtnRef = useRef<HTMLButtonElement>(null);
  const assetMenuRef = useRef<HTMLDivElement>(null);
  const expiryBtnRef = useRef<HTMLButtonElement>(null);
  const expiryMenuRef = useRef<HTMLDivElement>(null);

  const computePos = (el: HTMLButtonElement | null, menuWidth: number): MenuPosition => {
    if (!el) return { top: 0, left: 0 };
    const rect = el.getBoundingClientRect();
    const maxLeft = Math.max(8, window.innerWidth - menuWidth - 8);
    return {
      top: rect.bottom + 4,
      left: Math.min(Math.max(8, rect.left), maxLeft),
    };
  };

  useLayoutEffect(() => {
    if (!assetOpen && !expiryOpen) return;
    const sync = () => {
      if (assetOpen) setAssetPos(computePos(assetBtnRef.current, 192));
      if (expiryOpen) setExpiryPos(computePos(expiryBtnRef.current, 288));
    };
    sync();
    window.addEventListener('resize', sync);
    window.addEventListener('scroll', sync, true);
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('scroll', sync, true);
    };
  }, [assetOpen, expiryOpen]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        assetOpen &&
        !assetBtnRef.current?.contains(target) &&
        !assetMenuRef.current?.contains(target)
      ) {
        setAssetOpen(false);
      }
      if (
        expiryOpen &&
        !expiryBtnRef.current?.contains(target) &&
        !expiryMenuRef.current?.contains(target)
      ) {
        setExpiryOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAssetOpen(false);
        setExpiryOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [assetOpen, expiryOpen]);

  const toggleAsset = (asset: string) => {
    const has = filters.assets.includes(asset);
    const nextAssets = has
      ? filters.assets.filter((a) => a !== asset)
      : [...filters.assets, asset];
    onChange({ ...filters, assets: nextAssets });
  };

  const toggleExpiryDate = (dateKey: string) => {
    const has = filters.expiryDates.includes(dateKey);
    const nextDates = has
      ? filters.expiryDates.filter((d) => d !== dateKey)
      : [...filters.expiryDates, dateKey];
    onChange({ ...filters, expiryDates: nextDates, expiryBucket: 'all' });
  };

  const assetLabel =
    filters.assets.length === 0
      ? `All (${availableAssets.length || 0})`
      : filters.assets.length <= 2
        ? filters.assets.join(', ')
        : `${filters.assets.length} selected`;

  const expiryLabel =
    filters.expiryBucket !== 'all'
      ? `${filters.expiryBucket[0].toUpperCase()}${filters.expiryBucket.slice(1)}`
      : filters.expiryDates.length === 0
        ? 'All expiries'
        : filters.expiryDates.length === 1
          ? filters.expiryDates[0]
          : `${filters.expiryDates.length} dates`;

  const selectClass =
    'h-8 rounded bg-[#171B21] border border-white/10 px-2.5 text-[12px] text-[#E5E7EB] focus:border-[#527BFF] focus:outline-none cursor-pointer whitespace-nowrap';
  const inputClass =
    'h-8 w-[84px] rounded bg-[#171B21] border border-white/10 px-2 text-[12px] font-mono tabular-nums text-[#E5E7EB] focus:border-[#527BFF] focus:outline-none';
  const labelClass = 'text-[10px] font-medium text-[#9CA3AF] whitespace-nowrap';

  return (
    <div className="relative z-30 flex items-end gap-2.5 overflow-x-auto rounded bg-[#11151A] border border-white/[0.06] px-3 py-2">
      {/* 1. Asset */}
      <div className="relative flex flex-col gap-1 shrink-0">
        <label className={labelClass}>Asset</label>
        <button
          ref={assetBtnRef}
          type="button"
          aria-expanded={assetOpen}
          onClick={() => {
            setExpiryOpen(false);
            setAssetOpen((v) => !v);
          }}
          className="flex h-8 min-w-[110px] items-center justify-between gap-2 rounded bg-[#171B21] border border-white/10 px-2.5 text-[12px] text-[#E5E7EB] hover:border-white/20 cursor-pointer whitespace-nowrap"
        >
          <span className="truncate">{assetLabel}</span>
          <ChevronDown className="h-3.5 w-3.5 text-[#9CA3AF] shrink-0" />
        </button>

        {assetOpen &&
          createPortal(
            <div
              ref={assetMenuRef}
              style={{ top: assetPos.top, left: assetPos.left }}
              className="fixed z-[100] w-56 max-h-80 overflow-y-auto rounded bg-[#171B21] border border-white/15 py-1 shadow-2xl"
            >
              <button
                type="button"
                onClick={() => onChange({ ...filters, assets: [] })}
                className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[12px] text-[#E5E7EB] hover:bg-[#1F252E] cursor-pointer"
              >
                <span>All mutual assets</span>
                {filters.assets.length === 0 && <Check className="h-3.5 w-3.5 text-[#36C77A]" />}
              </button>
              <div className="my-1 h-px bg-white/10" />
              {availableAssets.length > 0 && (
                <div className="px-3 py-1 text-[10px] font-medium uppercase tracking-wide text-[#9CA3AF]">
                  Delta + Bybit
                </div>
              )}
              {availableAssets.length === 0 ? (
                <div className="px-3 py-2 text-[11px] text-[#9CA3AF]">
                  No matched assets in current mode.
                </div>
              ) : (
                availableAssets.map((asset) => {
                  const selected = filters.assets.includes(asset);
                  return (
                    <button
                      key={asset}
                      type="button"
                      onClick={() => toggleAsset(asset)}
                      className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[12px] text-[#E5E7EB] hover:bg-[#1F252E] cursor-pointer"
                    >
                      <span className="font-mono font-medium">{asset}</span>
                      {selected && <Check className="h-3.5 w-3.5 text-[#36C77A]" />}
                    </button>
                  );
                })
              )}
              {deltaOnlyAssets.length > 0 && (
                <>
                  <div className="my-1 h-px bg-white/10" />
                  <div className="px-3 py-1 text-[10px] font-medium uppercase tracking-wide text-[#9CA3AF]">
                    Delta only
                  </div>
                  {deltaOnlyAssets.map((asset) => {
                    const selected = filters.assets.includes(asset);
                    return (
                      <button
                        key={`d-${asset}`}
                        type="button"
                        onClick={() => toggleAsset(asset)}
                        className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[12px] text-[#9CA3AF] hover:bg-[#1F252E] hover:text-[#E5E7EB] cursor-pointer"
                      >
                        <span className="font-mono">{asset}</span>
                        <span className="text-[10px]">Delta</span>
                        {selected && <Check className="h-3.5 w-3.5 text-[#36C77A]" />}
                      </button>
                    );
                  })}
                </>
              )}
              {bybitOnlyAssets.length > 0 && (
                <>
                  <div className="my-1 h-px bg-white/10" />
                  <div className="px-3 py-1 text-[10px] font-medium uppercase tracking-wide text-[#9CA3AF]">
                    Bybit only (no Delta)
                  </div>
                  {bybitOnlyAssets.map((asset) => {
                    const selected = filters.assets.includes(asset);
                    return (
                      <button
                        key={`b-${asset}`}
                        type="button"
                        onClick={() => toggleAsset(asset)}
                        className="flex w-full items-center justify-between px-3 py-1.5 text-left text-[12px] text-[#9CA3AF] hover:bg-[#1F252E] hover:text-[#E5E7EB] cursor-pointer"
                      >
                        <span className="font-mono">{asset}</span>
                        <span className="inline-flex items-center gap-1.5 text-[10px]">
                          <span>Bybit</span>
                          {selected && <Check className="h-3.5 w-3.5 text-[#36C77A]" />}
                        </span>
                      </button>
                    );
                  })}
                </>
              )}
            </div>,
            document.body,
          )}
      </div>

      {/* 2. Expiry */}
      <div className="relative flex flex-col gap-1 shrink-0">
        <label className={labelClass}>Expiry</label>
        <button
          ref={expiryBtnRef}
          type="button"
          aria-expanded={expiryOpen}
          onClick={() => {
            setAssetOpen(false);
            setExpiryOpen((v) => !v);
          }}
          className="flex h-8 min-w-[122px] items-center justify-between gap-2 rounded bg-[#171B21] border border-white/10 px-2.5 text-[12px] text-[#E5E7EB] hover:border-white/20 cursor-pointer whitespace-nowrap"
        >
          <span className="truncate">{expiryLabel}</span>
          <ChevronDown className="h-3.5 w-3.5 text-[#9CA3AF] shrink-0" />
        </button>

        {expiryOpen &&
          createPortal(
            <div
              ref={expiryMenuRef}
              style={{ top: expiryPos.top, left: expiryPos.left }}
              className="fixed z-[100] w-72 max-h-72 overflow-y-auto rounded bg-[#171B21] border border-white/15 py-1 shadow-2xl"
            >
              <div className="grid grid-cols-4 gap-1 px-2 py-1">
                {(['all', 'daily', 'weekly', 'monthly'] as Array<'all' | ExpiryBucket>).map((b) => {
                  const active =
                    filters.expiryBucket === b && (b !== 'all' || filters.expiryDates.length === 0);
                  return (
                    <button
                      key={b}
                      type="button"
                      onClick={() => onChange({ ...filters, expiryBucket: b, expiryDates: [] })}
                      className={`rounded px-1.5 py-1 text-[11px] font-medium capitalize cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#527BFF] text-white'
                          : 'bg-[#0B0E11] text-[#9CA3AF] hover:text-[#E5E7EB]'
                      }`}
                    >
                      {b}
                    </button>
                  );
                })}
              </div>
              <div className="my-1 h-px bg-white/10" />
              {expiryOptions.length === 0 ? (
                <div className="px-3 py-2 text-[11px] text-[#9CA3AF]">
                  No matched expiries in current mode.
                </div>
              ) : (
                expiryOptions.map((opt) => {
                  const selected = filters.expiryDates.includes(opt.dateKey);
                  const offsetLabel =
                    opt.offsetMinutes === 0
                      ? 'exact'
                      : opt.offsetMinutes !== null
                        ? `${opt.offsetMinutes > 0 ? '+' : ''}${(opt.offsetMinutes / 60).toFixed(0)}h`
                        : '';
                  return (
                    <button
                      key={opt.dateKey}
                      type="button"
                      onClick={() => toggleExpiryDate(opt.dateKey)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-[12px] hover:bg-[#1F252E] cursor-pointer"
                    >
                      <div className="flex flex-col min-w-0">
                        <span className="font-mono text-[#E5E7EB]">
                          {opt.dateKey}{' '}
                          <span className="text-[10px] text-[#9CA3AF] capitalize">
                            · {opt.bucket} · {opt.contractCount}
                          </span>
                        </span>
                        <span className="text-[10px] font-mono text-[#9CA3AF] truncate">
                          D: {opt.deltaExpiryIso?.slice(11, 16) ?? '—'}Z · B: {opt.bybitExpiryIso?.slice(11, 16) ?? '—'}Z
                          {offsetLabel ? ` (${offsetLabel})` : ''}
                        </span>
                      </div>
                      {selected && <Check className="h-3.5 w-3.5 text-[#36C77A] shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>,
            document.body,
          )}
      </div>

      {/* 3. Type */}
      <div className="flex flex-col gap-1 shrink-0">
        <label htmlFor="filter-type" className={labelClass}>Type</label>
        <select
          id="filter-type"
          value={filters.type}
          onChange={(e) => onChange({ ...filters, type: e.target.value as TypeFilter })}
          className={selectClass}
        >
          <option value="all">Calls + Puts</option>
          <option value="call">Calls only</option>
          <option value="put">Puts only</option>
        </select>
      </div>

      {/* 4. Sort */}
      <div className="flex flex-col gap-1 shrink-0">
        <label htmlFor="filter-sort" className={labelClass}>Sort</label>
        <select
          id="filter-sort"
          value={filters.sort}
          onChange={(e) =>
            onChange({
              ...filters,
              sort: e.target.value as SortOption,
              columnSort: null,
            })
          }
          className={selectClass}
        >
          <option value="diff_usd_desc">Biggest diff $</option>
          <option value="diff_pct_desc">Biggest diff %</option>
          <option value="net_desc">Highest net edge</option>
          <option value="strike_asc">Lowest strike</option>
          <option value="strike_desc">Highest strike</option>
          <option value="liquidity_desc">Highest liquidity</option>
        </select>
      </div>

      {/* 5. Min diff ($) */}
      <div className="flex flex-col gap-1 shrink-0">
        <label htmlFor="filter-min-diff-usd" className={labelClass}>Min diff ($)</label>
        <input
          id="filter-min-diff-usd"
          type="number"
          min={0}
          step="any"
          value={filters.minDiffUsd}
          onChange={(e) =>
            onChange({ ...filters, minDiffUsd: Math.max(0, Number(e.target.value) || 0) })
          }
          className={inputClass}
        />
      </div>

      {/* 6. Min diff (%) */}
      <div className="flex flex-col gap-1 shrink-0">
        <label htmlFor="filter-min-diff-pct" className={labelClass}>Min diff (%)</label>
        <input
          id="filter-min-diff-pct"
          type="number"
          min={0}
          step="any"
          value={filters.minDiffPct}
          onChange={(e) =>
            onChange({ ...filters, minDiffPct: Math.max(0, Number(e.target.value) || 0) })
          }
          className={inputClass}
        />
      </div>

      {/* 7. Min price ($) */}
      <div className="flex flex-col gap-1 shrink-0">
        <label htmlFor="filter-min-price" className={labelClass}>Min price ($)</label>
        <input
          id="filter-min-price"
          type="number"
          min={0}
          step="any"
          value={filters.minPriceUsd}
          onChange={(e) =>
            onChange({ ...filters, minPriceUsd: Math.max(0, Number(e.target.value) || 0) })
          }
          className={inputClass}
        />
      </div>

      {/* 8. Pause / Resume */}
      <div className="flex flex-col gap-1 ml-auto shrink-0">
        <span className="text-[10px] opacity-0 select-none">Action</span>
        <button
          type="button"
          onClick={onTogglePause}
          className="inline-flex h-8 items-center justify-center gap-1.5 rounded bg-[#527BFF] px-4 text-[12px] font-semibold text-white hover:bg-[#4169E8] transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          {paused ? (
            <>
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Resume</span>
            </>
          ) : (
            <>
              <Pause className="h-3.5 w-3.5 fill-current" />
              <span>Pause</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
