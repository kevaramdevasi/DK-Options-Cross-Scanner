import type { FeeConfig } from '../types/market';
import type { QuoteSnapshot } from '../types/contract';
import type {
  ComputedOpportunity,
  DirectionFilter,
  MatchedPair,
  SpreadSide,
} from '../types/opportunity';
import { calculateFeeBreakdown } from './feeCalculator';
import { validatePairLiquidity } from './liquidityValidator';

function buildSide(
  buyOn: 'delta' | 'bybit',
  sellOn: 'delta' | 'bybit',
  buyAsk: number,
  sellBid: number,
  buyAskQtyBase: number | null,
  sellBidQtyBase: number | null,
): SpreadSide {
  const grossDiffUsd = sellBid - buyAsk;
  const grossDiffPct = buyAsk > 0 ? (grossDiffUsd / buyAsk) * 100 : 0;
  const maxMatchedQtyBase =
    buyAskQtyBase !== null && sellBidQtyBase !== null
      ? Math.max(0, Math.min(buyAskQtyBase, sellBidQtyBase))
      : 0;

  return {
    buyOn,
    sellOn,
    buyAsk,
    sellBid,
    buyAskQtyBase,
    sellBidQtyBase,
    grossDiffUsd,
    grossDiffPct,
    maxMatchedQtyBase,
  };
}

export function computeOpportunity(
  pair: MatchedPair,
  deltaQuote: QuoteSnapshot | null,
  bybitQuote: QuoteSnapshot | null,
  _direction: DirectionFilter,
  feeConfig: FeeConfig,
  nowMs: number,
): ComputedOpportunity {
  const check = validatePairLiquidity(pair, deltaQuote, bybitQuote, nowMs);

  // Direction A: Buy on Delta (Delta Ask), Sell on Bybit (Bybit Bid)
  const dirA =
    deltaQuote?.ask !== null &&
    deltaQuote?.ask !== undefined &&
    deltaQuote.ask > 0 &&
    bybitQuote?.bid !== null &&
    bybitQuote?.bid !== undefined &&
    bybitQuote.bid > 0
      ? buildSide(
          'delta',
          'bybit',
          deltaQuote.ask,
          bybitQuote.bid,
          deltaQuote.askQtyBase,
          bybitQuote.bidQtyBase,
        )
      : null;

  // Direction B: Buy on Bybit (Bybit Ask), Sell on Delta (Delta Bid)
  const dirB =
    bybitQuote?.ask !== null &&
    bybitQuote?.ask !== undefined &&
    bybitQuote.ask > 0 &&
    deltaQuote?.bid !== null &&
    deltaQuote?.bid !== undefined &&
    deltaQuote.bid > 0
      ? buildSide(
          'bybit',
          'delta',
          bybitQuote.ask,
          deltaQuote.bid,
          bybitQuote.askQtyBase,
          deltaQuote.bidQtyBase,
        )
      : null;

  // Always Buy on Delta (Delta Ask) and Short/Sell on Bybit (Bybit Bid)
  const activeDirection: SpreadSide | null = dirA;
  const hasPositiveEdge =
    activeDirection !== null && activeDirection.grossDiffUsd > 0;

  const spotPrice = bybitQuote?.spotPrice ?? deltaQuote?.spotPrice ?? null;
  const feeBreakdown = hasPositiveEdge
    ? calculateFeeBreakdown(activeDirection, spotPrice, feeConfig)
    : {
        available: false,
        buyFeeUsd: null,
        sellFeeUsd: null,
        conversionCostUsd: null,
        totalCostUsd: null,
        netEdgeUsd: null,
        netEdgePct: null,
        note: 'Bybit Bid is not above Delta Ask — no short edge to calculate.',
      };

  const lastUpdatedMs = Math.max(
    deltaQuote?.updatedAtMs ?? 0,
    bybitQuote?.updatedAtMs ?? 0,
  );

  return {
    pair,
    deltaQuote,
    bybitQuote,
    dirA,
    dirB,
    activeDirection,
    buyOn: activeDirection ? 'delta' : null,
    sellOn: activeDirection ? 'bybit' : null,
    // Strictly show $ and % ONLY when Bybit short price (bid) > Delta buy price (ask)
    // Formula: Diff $ = Bybit Bid - Delta Ask; Diff % = ((Bybit Bid - Delta Ask) / Delta Ask) * 100
    diffUsd: hasPositiveEdge ? activeDirection.grossDiffUsd : null,
    diffPct: hasPositiveEdge ? activeDirection.grossDiffPct : null,
    feeBreakdown,
    netUsd:
      hasPositiveEdge && feeBreakdown.available ? feeBreakdown.netEdgeUsd : null,
    maxExecutableQtyBase: activeDirection?.maxMatchedQtyBase ?? 0,
    isExecutable:
      check.isExecutable &&
      activeDirection !== null &&
      activeDirection.maxMatchedQtyBase > 0,
    isStale: check.isStale,
    exclusionReasons: [
      ...check.exclusionReasons,
      ...(activeDirection && activeDirection.maxMatchedQtyBase <= 0
        ? ['Insufficient executable top-of-book quantity on one or both legs']
        : []),
    ],
    lastUpdatedMs,
  };
}
