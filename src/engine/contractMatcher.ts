import type { MatchMode } from '../types/market';
import type { ExpiryBucket, ExpiryOption, NormalizedContract } from '../types/contract';
import type { MatchedPair, UnmatchedRecord } from '../types/opportunity';

export function classifyExpiryBucket(dateKey: string): ExpiryBucket {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return 'daily';
  const dt = new Date(Date.UTC(y, m - 1, d));
  const now = new Date();
  const daysOut = Math.round((dt.getTime() - now.getTime()) / 86_400_000);
  const dow = dt.getUTCDay(); // 5 = Friday

  if (daysOut <= 3) return 'daily';

  // Last Friday of the month -> monthly
  if (dow === 5) {
    const nextWeek = new Date(Date.UTC(y, m - 1, d + 7));
    if (nextWeek.getUTCMonth() !== dt.getUTCMonth()) {
      return 'monthly';
    }
    return 'weekly';
  }
  return 'daily';
}

function normalizeStrikeKey(strike: number): string {
  // Avoid floating point formatting drift (e.g. 45000 vs 45000.0)
  return Number(strike.toFixed(8)).toString();
}

export interface MatchResult {
  matchedPairs: MatchedPair[];
  unmatched: UnmatchedRecord[];
  mutuallySupportedAssets: string[];
  deltaOnlyAssets: string[];
  bybitOnlyAssets: string[];
  expiryOptions: ExpiryOption[];
}

export function matchContracts(
  deltaContracts: NormalizedContract[],
  bybitContracts: NormalizedContract[],
  mode: MatchMode,
): MatchResult {
  const unmatched: UnmatchedRecord[] = [];
  const matchedPairs: MatchedPair[] = [];

  // Index Bybit contracts by exact timestamp key AND by same-UTC-date key
  const bybitByExact = new Map<string, NormalizedContract>();
  const bybitByDate = new Map<string, NormalizedContract>();
  const matchedBybitIds = new Set<string>();

  for (const c of bybitContracts) {
    const strikeKey = normalizeStrikeKey(c.strike);
    bybitByExact.set(`${c.asset}|${c.expiryMs}|${strikeKey}|${c.optionType}`, c);
    bybitByDate.set(`${c.asset}|${c.expiryDateKey}|${strikeKey}|${c.optionType}`, c);
  }

  // Track which assets appear on both exchanges with active contracts
  const deltaAssets = new Set(deltaContracts.map((c) => c.asset));
  const bybitAssets = new Set(bybitContracts.map((c) => c.asset));
  const assetMatchCounts = new Map<string, number>();

  for (const dc of deltaContracts) {
    const strikeKey = normalizeStrikeKey(dc.strike);
    const exactKey = `${dc.asset}|${dc.expiryMs}|${strikeKey}|${dc.optionType}`;
    const dateKey = `${dc.asset}|${dc.expiryDateKey}|${strikeKey}|${dc.optionType}`;

    const exactMatch = bybitByExact.get(exactKey);
    const dateMatch = bybitByDate.get(dateKey);

    if (mode === 'exact_timestamp') {
      if (!exactMatch) {
        let reason = 'No matching contract on Bybit for this strike/type/date';
        if (!bybitAssets.has(dc.asset)) {
          reason = `${dc.asset} options not listed on Bybit`;
        } else if (dateMatch) {
          const offsetMin = Math.round((dc.expiryMs - dateMatch.expiryMs) / 60_000);
          const sign = offsetMin >= 0 ? '+' : '';
          reason = `Expiry timestamp offset (${sign}${offsetMin} min): Delta ${dc.expiryIso.slice(11, 16)} UTC vs Bybit ${dateMatch.expiryIso.slice(11, 16)} UTC`;
        }
        unmatched.push({
          symbol: dc.symbol,
          exchange: 'delta',
          asset: dc.asset,
          strike: dc.strike,
          optionType: dc.optionType,
          expiryIso: dc.expiryIso,
          settlementCurrency: dc.settlementCurrency,
          reason,
        });
        continue;
      }

      if (dc.premiumUnit !== exactMatch.premiumUnit) {
        unmatched.push({
          symbol: dc.symbol,
          exchange: 'delta',
          asset: dc.asset,
          strike: dc.strike,
          optionType: dc.optionType,
          expiryIso: dc.expiryIso,
          settlementCurrency: dc.settlementCurrency,
          reason: `Incompatible premium unit (${dc.premiumUnit} vs ${exactMatch.premiumUnit})`,
        });
        continue;
      }

      matchedBybitIds.add(exactMatch.id);
      assetMatchCounts.set(dc.asset, (assetMatchCounts.get(dc.asset) || 0) + 1);
      matchedPairs.push({
        pairKey: `${dc.asset}|${dc.expiryDateKey}|${strikeKey}|${dc.optionType}`,
        asset: dc.asset,
        strike: dc.strike,
        optionType: dc.optionType,
        expiryDateKey: dc.expiryDateKey,
        expiryBucket: classifyExpiryBucket(dc.expiryDateKey),
        delta: dc,
        bybit: exactMatch,
        expiryOffsetMinutes: 0,
        exactExpiryMatch: true,
        settlementCurrencyMatch: dc.settlementCurrency === exactMatch.settlementCurrency,
      });
    } else {
      // same_date mode: matches same UTC calendar date, strike, and option type,
      // explicitly preserving and surfacing expiryOffsetMinutes & settlementCurrencyMatch
      const bc = exactMatch ?? dateMatch;
      if (!bc) {
        const reason = !bybitAssets.has(dc.asset)
          ? `${dc.asset} options not listed on Bybit`
          : 'No matching strike/expiry/type on Bybit';
        unmatched.push({
          symbol: dc.symbol,
          exchange: 'delta',
          asset: dc.asset,
          strike: dc.strike,
          optionType: dc.optionType,
          expiryIso: dc.expiryIso,
          settlementCurrency: dc.settlementCurrency,
          reason,
        });
        continue;
      }

      if (dc.premiumUnit !== bc.premiumUnit) {
        unmatched.push({
          symbol: dc.symbol,
          exchange: 'delta',
          asset: dc.asset,
          strike: dc.strike,
          optionType: dc.optionType,
          expiryIso: dc.expiryIso,
          settlementCurrency: dc.settlementCurrency,
          reason: `Incompatible premium unit (${dc.premiumUnit} vs ${bc.premiumUnit})`,
        });
        continue;
      }

      const offsetMinutes = Math.round((dc.expiryMs - bc.expiryMs) / 60_000);
      matchedBybitIds.add(bc.id);
      assetMatchCounts.set(dc.asset, (assetMatchCounts.get(dc.asset) || 0) + 1);
      matchedPairs.push({
        pairKey: `${dc.asset}|${dc.expiryDateKey}|${strikeKey}|${dc.optionType}`,
        asset: dc.asset,
        strike: dc.strike,
        optionType: dc.optionType,
        expiryDateKey: dc.expiryDateKey,
        expiryBucket: classifyExpiryBucket(dc.expiryDateKey),
        delta: dc,
        bybit: bc,
        expiryOffsetMinutes: offsetMinutes,
        exactExpiryMatch: offsetMinutes === 0,
        settlementCurrencyMatch: dc.settlementCurrency === bc.settlementCurrency,
      });
    }
  }

  // Record a capped sample of unmatched Bybit contracts for diagnostics
  let bybitUnmatchedCount = 0;
  for (const bc of bybitContracts) {
    if (matchedBybitIds.has(bc.id)) continue;
    if (bybitUnmatchedCount < 250) {
      const reason = !deltaAssets.has(bc.asset)
        ? `${bc.asset} options not listed on Delta Exchange India`
        : mode === 'exact_timestamp'
          ? 'No exact-timestamp match on Delta Exchange India'
          : 'No matching strike/expiry/type on Delta Exchange India';
      unmatched.push({
        symbol: bc.symbol,
        exchange: 'bybit',
        asset: bc.asset,
        strike: bc.strike,
        optionType: bc.optionType,
        expiryIso: bc.expiryIso,
        settlementCurrency: bc.settlementCurrency,
        reason,
      });
      bybitUnmatchedCount += 1;
    }
  }

  const preferredOrder = ['BTC', 'ETH', 'XAUT', 'SOL', 'XRP', 'DOGE', 'MNT', 'HYPE', 'BNB'];
  const sortAssets = (list: string[]) =>
    list.sort((a, b) => {
      const ia = preferredOrder.indexOf(a);
      const ib = preferredOrder.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });

  const mutuallySupportedAssets = sortAssets([...assetMatchCounts.keys()]);
  const deltaOnlyAssets = sortAssets([...deltaAssets].filter((a) => !bybitAssets.has(a)));
  const bybitOnlyAssets = sortAssets([...bybitAssets].filter((a) => !deltaAssets.has(a)));

  // Build unique expiry options from matched pairs
  const expiryMap = new Map<string, ExpiryOption>();
  for (const p of matchedPairs) {
    const existing = expiryMap.get(p.expiryDateKey);
    if (existing) {
      existing.contractCount += 1;
    } else {
      expiryMap.set(p.expiryDateKey, {
        dateKey: p.expiryDateKey,
        label: p.expiryDateKey,
        bucket: p.expiryBucket,
        deltaExpiryIso: p.delta.expiryIso,
        bybitExpiryIso: p.bybit.expiryIso,
        deltaExpiryMs: p.delta.expiryMs,
        bybitExpiryMs: p.bybit.expiryMs,
        offsetMinutes: p.expiryOffsetMinutes,
        contractCount: 1,
      });
    }
  }
  const expiryOptions = [...expiryMap.values()].sort((a, b) =>
    a.dateKey.localeCompare(b.dateKey),
  );

  return {
    matchedPairs,
    unmatched,
    mutuallySupportedAssets,
    deltaOnlyAssets,
    bybitOnlyAssets,
    expiryOptions,
  };
}
