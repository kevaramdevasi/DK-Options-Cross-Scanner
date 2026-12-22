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
    const url = new URL('/v5/market/tickers', BYBIT_BASE);
    url.searchParams.set('category', 'option');
    if (rawCoin) url.searchParams.set('baseCoin', rawCoin);

    const upstream = await fetch(url.toString(), {
      headers: { Accept: 'application/json', 'User-Agent': 'OptionsCrossScanner/1.0' },
    });
    const text = await upstream.text();
    res.setHeader('Cache-Control', 's-maxage=2, stale-while-revalidate=5');
    res.status(upstream.status).setHeader('Content-Type', 'application/json').send(text);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Upstream error';
    res.status(502).json({ retCode: -1, retMsg: message });
  }
}
