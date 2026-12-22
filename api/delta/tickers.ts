const DELTA_BASE = 'https://api.india.delta.exchange';
const SYMBOL_LIST_RE = /^[A-Z0-9,_-]{1,120}$/;
const EXPIRY_DATE_RE = /^\d{2}-\d{2}-\d{4}$/;

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    res.status(405).json({ success: false, error: 'Method not allowed' });
    return;
  }

  const rawAssets = typeof req.query?.underlying_asset_symbols === 'string'
    ? req.query.underlying_asset_symbols.toUpperCase().trim()
    : '';
  const rawExpiry = typeof req.query?.expiry_date === 'string'
    ? req.query.expiry_date.trim()
    : '';

  if (rawAssets && !SYMBOL_LIST_RE.test(rawAssets)) {
    res.status(400).json({ success: false, error: 'Invalid underlying_asset_symbols' });
    return;
  }
  if (rawExpiry && !EXPIRY_DATE_RE.test(rawExpiry)) {
    res.status(400).json({ success: false, error: 'Invalid expiry_date' });
    return;
  }

  try {
    const url = new URL('/v2/tickers', DELTA_BASE);
    url.searchParams.set('contract_types', 'call_options,put_options');
    if (rawAssets) url.searchParams.set('underlying_asset_symbols', rawAssets);
    if (rawExpiry) url.searchParams.set('expiry_date', rawExpiry);

    const upstream = await fetch(url.toString(), {
      headers: { Accept: 'application/json', 'User-Agent': 'OptionsCrossScanner/1.0' },
    });
    const text = await upstream.text();
    res.setHeader('Cache-Control', 's-maxage=2, stale-while-revalidate=5');
    res.status(upstream.status).setHeader('Content-Type', 'application/json').send(text);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Upstream error';
    res.status(502).json({ success: false, error: message });
  }
}
