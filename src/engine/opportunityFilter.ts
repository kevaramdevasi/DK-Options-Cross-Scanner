import type { ComputedOpportunity, FilterState } from '../types/opportunity';

export function filterAndSortOpportunities(
  opportunities: ComputedOpportunity[],
  filters: FilterState,
): ComputedOpportunity[] {
  const assetSet = new Set(filters.assets);
  const expirySet = new Set(filters.expiryDates);

  const filtered = opportunities.filter((op) => {
    // Asset filter
    if (assetSet.size > 0 && !assetSet.has(op.pair.asset)) {
      return false;
    }

    // Expiry bucket filter
    if (filters.expiryBucket !== 'all' && op.pair.expiryBucket !== filters.expiryBucket) {
      return false;
    }

    // Specific expiry date multi-select filter
    if (expirySet.size > 0 && !expirySet.has(op.pair.expiryDateKey)) {
      return false;
    }

    // Option type filter
    if (filters.type === 'call' && op.pair.optionType !== 'Call') return false;
    if (filters.type === 'put' && op.pair.optionType !== 'Put') return false;

    // Must have executable Delta Ask + Bybit Bid quotes to show in comparison table
    if (!op.activeDirection) {
      return false;
    }

    // Min price filter (against Delta buy ask price)
    if (filters.minPriceUsd > 0 && op.activeDirection.buyAsk < filters.minPriceUsd) {
      return false;
    }

    // Min diff ($) filter (only rows where Bybit Bid > Delta Ask qualify)
    if (filters.minDiffUsd > 0 && (op.diffUsd === null || op.diffUsd < filters.minDiffUsd)) {
      return false;
    }

    // Min diff (%) filter (only rows where Bybit Bid > Delta Ask qualify)
    if (filters.minDiffPct > 0 && (op.diffPct === null || op.diffPct < filters.minDiffPct)) {
      return false;
    }

    return true;
  });

  // Sort
  const col = filters.columnSort;
  filtered.sort((a, b) => {
    if (col) {
      const mul = col.dir === 'asc' ? 1 : -1;
      switch (col.key) {
        case 'asset':
          return mul * a.pair.asset.localeCompare(b.pair.asset);
        case 'expiry':
          return mul * a.pair.expiryDateKey.localeCompare(b.pair.expiryDateKey);
        case 'strike':
          return mul * (a.pair.strike - b.pair.strike);
        case 'type':
          return mul * a.pair.optionType.localeCompare(b.pair.optionType);
        case 'deltaBid':
          return mul * ((a.deltaQuote?.bid ?? -Infinity) - (b.deltaQuote?.bid ?? -Infinity));
        case 'deltaAsk':
          return mul * ((a.deltaQuote?.ask ?? -Infinity) - (b.deltaQuote?.ask ?? -Infinity));
        case 'bybitBid':
          return mul * ((a.bybitQuote?.bid ?? -Infinity) - (b.bybitQuote?.bid ?? -Infinity));
        case 'bybitAsk':
          return mul * ((a.bybitQuote?.ask ?? -Infinity) - (b.bybitQuote?.ask ?? -Infinity));
        case 'buyOn':
          return mul * (a.buyOn || '').localeCompare(b.buyOn || '');
        case 'diffUsd':
          return mul * ((a.diffUsd ?? -Infinity) - (b.diffUsd ?? -Infinity));
        case 'diffPct':
          return mul * ((a.diffPct ?? -Infinity) - (b.diffPct ?? -Infinity));
        case 'net':
          return mul * ((a.netUsd ?? -Infinity) - (b.netUsd ?? -Infinity));
      }
    }

    switch (filters.sort) {
      case 'diff_usd_desc':
        return (b.diffUsd ?? -Infinity) - (a.diffUsd ?? -Infinity);
      case 'diff_pct_desc':
        return (b.diffPct ?? -Infinity) - (a.diffPct ?? -Infinity);
      case 'net_desc':
        return (b.netUsd ?? -Infinity) - (a.netUsd ?? -Infinity);
      case 'strike_asc':
        return a.pair.strike - b.pair.strike;
      case 'strike_desc':
        return b.pair.strike - a.pair.strike;
      case 'liquidity_desc':
        return b.maxExecutableQtyBase - a.maxExecutableQtyBase;
      default:
        return (b.diffUsd ?? -Infinity) - (a.diffUsd ?? -Infinity);
    }
  });

  return filtered;
}
