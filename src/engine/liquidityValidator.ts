import type { QuoteSnapshot } from '../types/contract';
import type { MatchedPair } from '../types/opportunity';

export const STALE_THRESHOLD_MS = 120_000; // 2 min without ticker/REST refresh considered stale

export interface LiquidityCheck {
  isExecutable: boolean;
  isStale: boolean;
  exclusionReasons: string[];
}

export function validatePairLiquidity(
  pair: MatchedPair,
  deltaQuote: QuoteSnapshot | null,
  bybitQuote: QuoteSnapshot | null,
  nowMs: number,
): LiquidityCheck {
  const reasons: string[] = [];
  let isStale = false;

  if (!pair.delta.isTradable) {
    reasons.push(`Delta contract status: ${pair.delta.tradingStatus}`);
  }
  if (!pair.bybit.isTradable) {
    reasons.push(`Bybit contract status: ${pair.bybit.tradingStatus}`);
  }

  if (!deltaQuote) {
    reasons.push('Missing Delta quote snapshot');
  } else {
    if (deltaQuote.bid === null && deltaQuote.ask === null) {
      reasons.push('Empty Delta order book (no bid/ask)');
    } else if (deltaQuote.bid === null) {
      reasons.push('No Delta best bid');
    } else if (deltaQuote.ask === null) {
      reasons.push('No Delta best ask');
    }
    if (deltaQuote.bid !== null && deltaQuote.ask !== null && deltaQuote.bid >= deltaQuote.ask) {
      reasons.push('Crossed/invalid Delta top-of-book');
    }
    if (nowMs - deltaQuote.updatedAtMs > STALE_THRESHOLD_MS) {
      isStale = true;
      reasons.push('Delta quote is stale (>2m old)');
    }
  }

  if (!bybitQuote) {
    reasons.push('Missing Bybit quote snapshot');
  } else {
    if (bybitQuote.bid === null && bybitQuote.ask === null) {
      reasons.push('Empty Bybit order book (no bid/ask)');
    } else if (bybitQuote.bid === null) {
      reasons.push('No Bybit best bid');
    } else if (bybitQuote.ask === null) {
      reasons.push('No Bybit best ask');
    }
    if (bybitQuote.bid !== null && bybitQuote.ask !== null && bybitQuote.bid >= bybitQuote.ask) {
      reasons.push('Crossed/invalid Bybit top-of-book');
    }
    if (nowMs - bybitQuote.updatedAtMs > STALE_THRESHOLD_MS) {
      isStale = true;
      reasons.push('Bybit quote is stale (>2m old)');
    }
  }

  if (!pair.exactExpiryMatch) {
    const hrs = (Math.abs(pair.expiryOffsetMinutes) / 60).toFixed(1).replace(/\.0$/, '');
    const sign = pair.expiryOffsetMinutes >= 0 ? '+' : '-';
    reasons.push(`Settlement time offset (${sign}${hrs}h): Delta ${pair.delta.expiryIso.slice(11, 16)} UTC vs Bybit ${pair.bybit.expiryIso.slice(11, 16)} UTC`);
  }

  if (!pair.settlementCurrencyMatch) {
    reasons.push(`Settlement basis: Delta ${pair.delta.settlementCurrency} vs Bybit ${pair.bybit.settlementCurrency}`);
  }

  const hasValidTwoSidedBooks =
    deltaQuote !== null &&
    bybitQuote !== null &&
    deltaQuote.bid !== null &&
    deltaQuote.ask !== null &&
    bybitQuote.bid !== null &&
    bybitQuote.ask !== null &&
    deltaQuote.bid < deltaQuote.ask &&
    bybitQuote.bid < bybitQuote.ask &&
    !isStale &&
    pair.delta.isTradable &&
    pair.bybit.isTradable;

  return {
    isExecutable: hasValidTwoSidedBooks,
    isStale,
    exclusionReasons: reasons,
  };
}
