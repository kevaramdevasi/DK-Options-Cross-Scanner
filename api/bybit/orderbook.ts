const BYBIT_BASE = 'https://api.bybit.com';
const OPTION_SYMBOL_RE = /^[A-Z0-9-]{3,64}$/;

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    res.status(405).json({ retCode: -1, retMsg: 'Method not allowed' });
    return;
  }

  const rawSymbol = typeof req.query?.symbol === 'string' ? req.query.symbol.toUpperCase().trim() : '';
  const rawLimit = typeof req.query?.limit === 'string' ? Number(req.query.limit) : 25;

  if (!rawSymbol || !OPTION_SYMBOL_RE.test(rawSymbol)) {
    res.status(400).json({ retCode: -1, retMsg: 'Valid option symbol is required' });
    return;
  }
  const safeLimit = [1, 25].includes(rawLimit) ? rawLimit : 25;

  try {
    const url = new URL('/v5/market/orderbook', BYBIT_BASE);
    url.searchParams.set('category', 'option');
    url.searchParams.set('symbol', rawSymbol);
    url.searchParams.set('limit', String(safeLimit));

    const upstream = await fetch(url.toString(), {
      headers: { Accept: 'application/json', 'User-Agent': 'OptionsCrossScanner/1.0' },
    });
    const text = await upstream.text();
    res.setHeader('Cache-Control', 's-maxage=1, stale-while-revalidate=3');
    res.status(upstream.status).setHeader('Content-Type', 'application/json').send(text);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Upstream error';
    res.status(502).json({ retCode: -1, retMsg: message });
  }
}
