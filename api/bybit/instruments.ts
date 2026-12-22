const BYBIT_BASE = 'https://api.bybit.com';
const ASSET_RE = /^[A-Z0-9]{1,16}$/;

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    res.status(405).json({ retCode: -1, retMsg: 'Method not allowed' });
    return;
  }

  const rawCoin = typeof req.query?.baseCoin === 'string'
    ? req.query.baseCoin.toUpperCase().trim()
    : '';
  if (rawCoin && !ASSET_RE.test(rawCoin)) {
    res.status(400).json({ retCode: -1, retMsg: 'Invalid baseCoin' });
    return;
  }

  try {
    const allInstruments: unknown[] = [];
    let cursor = '';
    let page = 0;

    while (page < 15) {
      page += 1;
      const url = new URL('/v5/market/instruments-info', BYBIT_BASE);
      url.searchParams.set('category', 'option');
      url.searchParams.set('limit', '1000');
      if (rawCoin) url.searchParams.set('baseCoin', rawCoin);
      if (cursor) url.searchParams.set('cursor', cursor);

      const upstream = await fetch(url.toString(), {
        headers: { Accept: 'application/json', 'User-Agent': 'OptionsCrossScanner/1.0' },
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({ retCode: upstream.status, retMsg: `Bybit HTTP ${upstream.status}` });
        return;
      }
      const parsed = (await upstream.json()) as {
        retCode?: number;
        retMsg?: string;
        result?: { list?: unknown[]; nextPageCursor?: string };
      };
      if (parsed.retCode !== 0) {
        res.status(502).json({ retCode: parsed.retCode ?? -1, retMsg: parsed.retMsg || 'Bybit error' });
        return;
      }
      const list = parsed.result?.list ?? [];
      allInstruments.push(...list);
      const nextCursor = parsed.result?.nextPageCursor ?? '';
      if (!nextCursor || nextCursor === cursor || list.length === 0) break;
      cursor = nextCursor;
    }

    res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=30');
    res.status(200).json({
      retCode: 0,
      retMsg: 'success',
      time: Date.now(),
      result: { category: 'option', list: allInstruments },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Upstream error';
    res.status(502).json({ retCode: -1, retMsg: message });
  }
}
