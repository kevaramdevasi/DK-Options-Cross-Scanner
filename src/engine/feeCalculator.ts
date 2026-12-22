import type { FeeConfig } from '../types/market';
import type { FeeBreakdown, SpreadSide } from '../types/opportunity';

/**
 * Computes net edge after configurable trading fees and USD/USDT conversion cost.
 * Strictly returns available=false (Net = N/A) when fee schedule is not enabled/verified by user.
 * Never invents fee values.
 */
export function calculateFeeBreakdown(
  side: SpreadSide | null,
  spotPrice: number | null,
  feeConfig: FeeConfig,
): FeeBreakdown {
  if (!feeConfig.enabled) {
    return {
      available: false,
      buyFeeUsd: null,
      sellFeeUsd: null,
      conversionCostUsd: null,
      totalCostUsd: null,
      netEdgeUsd: null,
      netEdgePct: null,
      note: 'Fee schedule unverified — enable and configure maker/taker fees in Fees panel to compute net edge.',
    };
  }

  if (!side) {
    return {
      available: false,
      buyFeeUsd: null,
      sellFeeUsd: null,
      conversionCostUsd: null,
      totalCostUsd: null,
      netEdgeUsd: null,
      netEdgePct: null,
      note: 'Missing executable bid/ask on one or both legs.',
    };
  }

  // Standard crypto options fee formula (per 1 underlying unit):
  // fee = min(feeRate * spotPrice, premiumCapRate * optionPremium)
  const effectiveSpot = spotPrice !== null && spotPrice > 0 ? spotPrice : null;
  if (effectiveSpot === null) {
    return {
      available: false,
      buyFeeUsd: null,
      sellFeeUsd: null,
      conversionCostUsd: null,
      totalCostUsd: null,
      netEdgeUsd: null,
      netEdgePct: null,
      note: 'Spot/index price unavailable to calculate notional option fee.',
    };
  }

  const calcLegFee = (exchange: 'delta' | 'bybit', optionPrice: number): number => {
    const rate = exchange === 'delta' ? feeConfig.deltaRate : feeConfig.bybitRate;
    const cap = exchange === 'delta' ? feeConfig.deltaPremiumCap : feeConfig.bybitPremiumCap;
    const notionalFee = Math.max(0, rate) * effectiveSpot;
    if (cap > 0) {
      return Math.min(notionalFee, cap * Math.max(0, optionPrice));
    }
    return notionalFee;
  };

  const buyFeeUsd = calcLegFee(side.buyOn, side.buyAsk);
  const sellFeeUsd = calcLegFee(side.sellOn, side.sellBid);
  const conversionCostUsd = Math.max(0, feeConfig.fxConversionCostUsd);
  const totalCostUsd = buyFeeUsd + sellFeeUsd + conversionCostUsd;
  const netEdgeUsd = side.grossDiffUsd - totalCostUsd;
  const netEdgePct = side.buyAsk > 0 ? (netEdgeUsd / side.buyAsk) * 100 : null;

  return {
    available: true,
    buyFeeUsd,
    sellFeeUsd,
    conversionCostUsd,
    totalCostUsd,
    netEdgeUsd,
    netEdgePct,
    note: `Computed using configured ${feeConfig.orderType} rates and $${conversionCostUsd.toFixed(2)} conversion cost.`,
  };
}
