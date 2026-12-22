const DELTA_BASE = 'https://api.india.delta.exchange';

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    res.status(405).json({ success: false, error: 'Method not allowed' });
    return;
  }

  try {
    const allProducts: unknown[] = [];
    let after: string | null = null;
    let page = 0;

    while (page < 10) {
      page += 1;
      const url = new URL('/v2/products', DELTA_BASE);
      url.searchParams.set('contract_types', 'call_options,put_options');
      url.searchParams.set('page_size', '500');
      if (after) url.searchParams.set('after', after);

      const upstream = await fetch(url.toString(), {
        headers: { Accept: 'application/json', 'User-Agent': 'OptionsCrossScanner/1.0' },
      });
      if (!upstream.ok) {
        res.status(upstream.status).json({ success: false, error: `Delta HTTP ${upstream.status}` });
        return;
      }
      const parsed = (await upstream.json()) as {
        result?: unknown[];
        meta?: { after?: string | null; total_count?: number };
      };
      if (Array.isArray(parsed.result)) allProducts.push(...parsed.result);
      const nextAfter = parsed.meta?.after ?? null;
      if (!nextAfter || !parsed.result?.length) break;
      if (parsed.meta?.total_count && allProducts.length >= parsed.meta.total_count) break;
      after = nextAfter;
    }

    res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=30');
    res.status(200).json({
      success: true,
      fetched_at: Date.now(),
      total_count: allProducts.length,
      result: allProducts,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Upstream error';
    res.status(502).json({ success: false, error: message });
  }
}
