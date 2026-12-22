import { useEffect, useState } from 'react';
import type { OrderBookSnapshot } from '../types/contract';
import type { ComputedOpportunity } from '../types/opportunity';
import { fetchBybitOrderBook } from '../exchanges/bybit/bybitRest';
import { formatIstTime } from '../hooks/useExchangeStatus';

interface OpportunityDetailsProps {
  op: ComputedOpportunity;
}

function fmt(n: number | null | undefined, digits = 2): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return n.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtQty(n: number | null | undefined, asset: string): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  return `${n.toLocaleString('en-US', { minimumFractionDigits: 3, maximumFractionDigits: 4 })} ${asset}`;
}

export function OpportunityDetails({ op }: OpportunityDetailsProps) {
  const [orderBook, setOrderBook] = useState<OrderBookSnapshot | null>(null);
  const [obLoading, setObLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setObLoading(true);
    fetchBybitOrderBook(op.pair.bybit.symbol, 25)
      .then((snap) => {
        if (active) setOrderBook(snap);
      })
      .catch(() => {
        if (active) setOrderBook(null);
      })
      .finally(() => {
        if (active) setObLoading(false);
      });
    return () => {
      active = false;
    };
  }, [op.pair.bybit.symbol]);

  const { pair, deltaQuote, bybitQuote, dirA, dirB, feeBreakdown, exclusionReasons } = op;

  return (
    <div className="bg-[#0F1318] border-t border-white/[0.08] px-4 py-3 text-[11px] text-[#E5E7EB]">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        {/* Column 1: Contract Specs */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
            Contract Specifications
          </div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1 font-mono text-[11px]">
            <span className="text-[#9CA3AF]">Delta symbol</span>
            <span className="truncate text-right" title={pair.delta.symbol}>{pair.delta.symbol}</span>
            <span className="text-[#9CA3AF]">Bybit symbol</span>
            <span className="truncate text-right" title={pair.bybit.symbol}>{pair.bybit.symbol}</span>
            <span className="text-[#9CA3AF]">Delta expiry</span>
            <span className="text-right">{pair.delta.expiryIso.slice(0, 16).replace('T', ' ')}Z</span>
            <span className="text-[#9CA3AF]">Bybit expiry</span>
            <span className="text-right">{pair.bybit.expiryIso.slice(0, 16).replace('T', ' ')}Z</span>
            <span className="text-[#9CA3AF]">Settlement</span>
            <span className="text-right">
              {pair.delta.settlementCurrency} / {pair.bybit.settlementCurrency}
            </span>
            <span className="text-[#9CA3AF]">Delta mult.</span>
            <span className="text-right">{pair.delta.contractMultiplier} {pair.asset}</span>
          </div>
        </div>

        {/* Column 2: Fixed Execution (Buy Delta → Short Bybit) */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
            Buy Delta → Short Bybit
          </div>
          <div className="space-y-1.5 font-mono text-[11px]">
            <div className="rounded bg-[#171B21] px-2.5 py-2 border border-white/10">
              <div className="flex justify-between gap-2">
                <span className="text-[#9CA3AF]">Edge ($ / %)</span>
                <span
                  className={
                    dirA && dirA.grossDiffUsd > 0
                      ? 'text-[#36C77A] font-semibold'
                      : 'text-[#9CA3AF]'
                  }
                >
                  {dirA && dirA.grossDiffUsd > 0
                    ? `+$${fmt(dirA.grossDiffUsd)} · ${dirA.grossDiffPct.toFixed(2)}%`
                    : '— (no edge)'}
                </span>
              </div>
              <div className="mt-1 space-y-0.5 text-[10px] text-[#D1D5DB]">
                <div>Buy Delta Ask: {dirA ? `$${fmt(dirA.buyAsk)}` : '—'}</div>
                <div>Short Bybit Bid: {dirA ? `$${fmt(dirA.sellBid)}` : '—'}</div>
                <div className="text-[#9CA3AF]">
                  {dirA
                    ? `Max matched qty: ${fmtQty(dirA.maxMatchedQtyBase, pair.asset)}`
                    : 'Incomplete top-of-book'}
                </div>
              </div>
            </div>
            <div className="text-[10px] font-sans text-[#9CA3AF] leading-snug">
              Formula: <span className="font-mono text-[#E5E7EB]">(Bybit Bid − Delta Ask) / Delta Ask × 100</span>. Shown only when Bybit Bid &gt; Delta Ask.
            </div>
            {dirB && dirB.grossDiffUsd > 0 && (
              <div className="rounded bg-[#11151A] px-2 py-1 border border-white/[0.06] text-[10px] text-[#9CA3AF]">
                Reverse (Buy Bybit / Sell Delta, unused): +${fmt(dirB.grossDiffUsd)}
              </div>
            )}
          </div>
        </div>

        {/* Column 3: Liquidity, Greeks & Fees */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
            Liquidity & Fee Breakdown
          </div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1 font-mono text-[11px]">
            <span className="text-[#9CA3AF]">Delta B/A qty</span>
            <span className="text-right">
              {deltaQuote?.bidQtyRaw ?? '—'} / {deltaQuote?.askQtyRaw ?? '—'} cts
            </span>
            <span className="text-[#9CA3AF]">Delta base qty</span>
            <span className="text-right">
              {fmt(deltaQuote?.bidQtyBase, 3)} / {fmt(deltaQuote?.askQtyBase, 3)}
            </span>
            <span className="text-[#9CA3AF]">Bybit B/A qty</span>
            <span className="text-right">
              {fmt(bybitQuote?.bidQtyBase, 3)} / {fmt(bybitQuote?.askQtyBase, 3)}
            </span>
            <span className="text-[#9CA3AF]">Mark IV (D / B)</span>
            <span className="text-right">
              {deltaQuote?.greeks.markIv !== null && deltaQuote?.greeks.markIv !== undefined
                ? `${(deltaQuote.greeks.markIv * 100).toFixed(1)}%`
                : '—'}{' '}
              /{' '}
              {bybitQuote?.greeks.markIv !== null && bybitQuote?.greeks.markIv !== undefined
                ? `${(bybitQuote.greeks.markIv * 100).toFixed(1)}%`
                : '—'}
            </span>
            <span className="text-[#9CA3AF]">Delta / Vega (B)</span>
            <span className="text-right">
              {fmt(bybitQuote?.greeks.delta, 3)} / {fmt(bybitQuote?.greeks.vega, 2)}
            </span>
            <span className="text-[#9CA3AF]">Est. Fees</span>
            <span className="text-right">
              {feeBreakdown.available ? `$${fmt(feeBreakdown.totalCostUsd)}` : 'N/A'}
            </span>
          </div>
          <div className="text-[10px] text-[#9CA3AF] leading-snug">{feeBreakdown.note}</div>
        </div>

        {/* Column 4: Bybit Top-of-Book Snapshot & Basis Notes */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#9CA3AF]">
            Bybit Depth (Top 4) · {formatIstTime(op.lastUpdatedMs || null)}
          </div>
          {obLoading ? (
            <div className="text-[11px] text-[#9CA3AF]">Loading order book snapshot…</div>
          ) : orderBook && (orderBook.bids.length > 0 || orderBook.asks.length > 0) ? (
            <div className="grid grid-cols-2 gap-2 font-mono text-[10px]">
              <div>
                <div className="text-[#36C77A] mb-0.5">Bids</div>
                {orderBook.bids.slice(0, 4).map((lv, i) => (
                  <div key={i} className="flex justify-between">
                    <span>{fmt(lv.price, 2)}</span>
                    <span className="text-[#9CA3AF]">{fmt(lv.size, 3)}</span>
                  </div>
                ))}
              </div>
              <div>
                <div className="text-[#EF5350] mb-0.5">Asks</div>
                {orderBook.asks.slice(0, 4).map((lv, i) => (
                  <div key={i} className="flex justify-between">
                    <span>{fmt(lv.price, 2)}</span>
                    <span className="text-[#9CA3AF]">{fmt(lv.size, 3)}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="text-[11px] text-[#9CA3AF]">No live depth levels available.</div>
          )}

          {exclusionReasons.length > 0 && (
            <div className="mt-2 rounded bg-[#351B20]/60 border border-[#EF5350]/30 px-2 py-1 text-[10px] text-[#E5E7EB]">
              <div className="font-semibold text-[#EF5350]">Validation Notes:</div>
              <ul className="list-disc pl-3.5 space-y-0.5 text-[#D1D5DB]">
                {exclusionReasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
