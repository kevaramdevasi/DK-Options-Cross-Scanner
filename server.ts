import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_DELTA_HOSTS = new Set(['api.india.delta.exchange', 'api.delta.exchange']);
const ALLOWED_BYBIT_HOSTS = new Set(['api.bybit.com', 'api.bytick.com']);

function resolveBaseUrl(envVal: string | undefined, fallback: string, allowlist: Set<string>): string {
  const candidate = (envVal || fallback).trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' || !allowlist.has(parsed.hostname)) {
      return fallback;
    }
    return parsed.origin;
  } catch {
    return fallback;
  }
}

const DELTA_BASE = resolveBaseUrl(
  process.env.DELTA_REST_BASE,
  'https://api.india.delta.exchange',
  ALLOWED_DELTA_HOSTS,
);
const BYBIT_BASE = resolveBaseUrl(
  process.env.BYBIT_REST_BASE,
  'https://api.bybit.com',
  ALLOWED_BYBIT_HOSTS,
);

const SYMBOL_LIST_RE = /^[A-Z0-9,_-]{1,120}$/;
const ASSET_RE = /^[A-Z0-9]{1,16}$/;
const EXPIRY_DATE_RE = /^\d{2}-\d{2}-\d{4}$/;
const OPTION_SYMBOL_RE = /^[A-Z0-9-]{3,64}$/;

// In-memory short TTL cache to prevent upstream rate-limiting across bursts
interface CacheEntry {
  expiresAt: number;
  status: number;
  body: string;
}
const responseCache = new Map<string, CacheEntry>();

function getCached(key: string): CacheEntry | null {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  return entry;
}

function setCached(key: string, status: number, body: string, ttlMs: number): void {
  if (responseCache.size > 150) {
    const firstKey = responseCache.keys().next().value;
    if (firstKey) responseCache.delete(firstKey);
  }
  responseCache.set(key, { expiresAt: Date.now() + ttlMs, status, body });
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 12000): Promise<{ status: number; body: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const upstream = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'User-Agent': 'OptionsCrossScanner/1.0',
      },
      signal: controller.signal,
    });
    const body = await upstream.text();
    return { status: upstream.status, body };
  } finally {
    clearTimeout(timer);
  }
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      timestamp: Date.now(),
      sources: {
        deltaRest: DELTA_BASE,
        bybitRest: BYBIT_BASE,
      },
    });
  });

  // GET /api/delta/products
  app.get('/api/delta/products', async (_req: Request, res: Response) => {
    const cacheKey = 'delta:products';
    const cached = getCached(cacheKey);
    if (cached) {
      res.status(cached.status).type('application/json').send(cached.body);
      return;
    }

    try {
      const allProducts: unknown[] = [];
      let after: string | null = null;
      let page = 0;
      const maxPages = 10;

      while (page < maxPages) {
        page += 1;
        const url = new URL('/v2/products', DELTA_BASE);
        url.searchParams.set('contract_types', 'call_options,put_options');
        url.searchParams.set('page_size', '500');
        if (after) url.searchParams.set('after', after);

        const result = await fetchJsonWithTimeout(url.toString());
        if (result.status !== 200) {
          res.status(result.status).json({
            success: false,
            error: `Delta products API returned HTTP ${result.status}`,
            detail: result.body.slice(0, 500),
          });
          return;
        }

        const parsed = JSON.parse(result.body) as {
          success?: boolean;
          result?: unknown[];
          meta?: { after?: string | null; total_count?: number };
        };

        if (Array.isArray(parsed.result)) {
          allProducts.push(...parsed.result);
        }

        const nextAfter = parsed.meta?.after ?? null;
        if (!nextAfter || !parsed.result || parsed.result.length === 0) break;
        if (parsed.meta?.total_count && allProducts.length >= parsed.meta.total_count) break;
        after = nextAfter;
      }

      const payload = JSON.stringify({
        success: true,
        fetched_at: Date.now(),
        total_count: allProducts.length,
        result: allProducts,
      });
      setCached(cacheKey, 200, payload, 20_000);
      res.status(200).type('application/json').send(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error fetching Delta products';
      res.status(502).json({ success: false, error: message });
    }
  });

  // GET /api/delta/tickers
  app.get('/api/delta/tickers', async (req: Request, res: Response) => {
    const rawAssets = typeof req.query.underlying_asset_symbols === 'string'
      ? req.query.underlying_asset_symbols.toUpperCase().trim()
      : '';
    const rawExpiry = typeof req.query.expiry_date === 'string'
      ? req.query.expiry_date.trim()
      : '';

    if (rawAssets && !SYMBOL_LIST_RE.test(rawAssets)) {
      res.status(400).json({ success: false, error: 'Invalid underlying_asset_symbols parameter' });
      return;
    }
    if (rawExpiry && !EXPIRY_DATE_RE.test(rawExpiry)) {
      res.status(400).json({ success: false, error: 'Invalid expiry_date parameter (expected DD-MM-YYYY)' });
      return;
    }

    const cacheKey = `delta:tickers:${rawAssets}:${rawExpiry}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.status(cached.status).type('application/json').send(cached.body);
      return;
    }

    try {
      const url = new URL('/v2/tickers', DELTA_BASE);
      url.searchParams.set('contract_types', 'call_options,put_options');
      if (rawAssets) url.searchParams.set('underlying_asset_symbols', rawAssets);
      if (rawExpiry) url.searchParams.set('expiry_date', rawExpiry);

      const result = await fetchJsonWithTimeout(url.toString());
      if (result.status !== 200) {
        res.status(result.status).json({
          success: false,
          error: `Delta tickers API returned HTTP ${result.status}`,
          detail: result.body.slice(0, 500),
        });
        return;
      }

      setCached(cacheKey, 200, result.body, 3_000);
      res.status(200).type('application/json').send(result.body);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error fetching Delta tickers';
      res.status(502).json({ success: false, error: message });
    }
  });

  // GET /api/bybit/instruments
  app.get('/api/bybit/instruments', async (req: Request, res: Response) => {
    const rawCoin = typeof req.query.baseCoin === 'string'
      ? req.query.baseCoin.toUpperCase().trim()
      : '';

    if (rawCoin && !ASSET_RE.test(rawCoin)) {
      res.status(400).json({ retCode: -1, retMsg: 'Invalid baseCoin parameter' });
      return;
    }

    const cacheKey = `bybit:instruments:${rawCoin}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.status(cached.status).type('application/json').send(cached.body);
      return;
    }

    try {
      const allInstruments: unknown[] = [];
      let cursor = '';
      let page = 0;
      const maxPages = 15;

      while (page < maxPages) {
        page += 1;
        const url = new URL('/v5/market/instruments-info', BYBIT_BASE);
        url.searchParams.set('category', 'option');
        url.searchParams.set('limit', '1000');
        if (rawCoin) url.searchParams.set('baseCoin', rawCoin);
        if (cursor) url.searchParams.set('cursor', cursor);

        const result = await fetchJsonWithTimeout(url.toString());
        if (result.status !== 200) {
          res.status(result.status).json({
            retCode: result.status,
            retMsg: `Bybit instruments API returned HTTP ${result.status}`,
            detail: result.body.slice(0, 500),
          });
          return;
        }

        const parsed = JSON.parse(result.body) as {
          retCode?: number;
          retMsg?: string;
          result?: { list?: unknown[]; nextPageCursor?: string };
        };

        if (parsed.retCode !== 0) {
          res.status(502).json({
            retCode: parsed.retCode ?? -1,
            retMsg: parsed.retMsg || 'Bybit API error',
          });
          return;
        }

        const list = parsed.result?.list ?? [];
        allInstruments.push(...list);

        const nextCursor = parsed.result?.nextPageCursor ?? '';
        // Bybit returns baseCoin name or cursor token; stop if empty or repeats
        if (!nextCursor || nextCursor === cursor || list.length === 0) break;
        // When baseCoin was omitted, Bybit returns next coin symbol as cursor which stops at 1000 or repeats;
        // still safe to break when list < limit if cursor is unchanged.
        cursor = nextCursor;
      }

      const payload = JSON.stringify({
        retCode: 0,
        retMsg: 'success',
        time: Date.now(),
        result: {
          category: 'option',
          list: allInstruments,
        },
      });
      setCached(cacheKey, 200, payload, 20_000);
      res.status(200).type('application/json').send(payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error fetching Bybit instruments';
      res.status(502).json({ retCode: -1, retMsg: message });
    }
  });

  // GET /api/bybit/tickers
  app.get('/api/bybit/tickers', async (req: Request, res: Response) => {
    const rawCoin = typeof req.query.baseCoin === 'string'
      ? req.query.baseCoin.toUpperCase().trim()
      : '';

    if (rawCoin && !ASSET_RE.test(rawCoin)) {
      res.status(400).json({ retCode: -1, retMsg: 'Invalid baseCoin parameter' });
      return;
    }

    const cacheKey = `bybit:tickers:${rawCoin}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.status(cached.status).type('application/json').send(cached.body);
      return;
    }

    try {
      const url = new URL('/v5/market/tickers', BYBIT_BASE);
      url.searchParams.set('category', 'option');
      if (rawCoin) url.searchParams.set('baseCoin', rawCoin);

      const result = await fetchJsonWithTimeout(url.toString());
      if (result.status !== 200) {
        res.status(result.status).json({
          retCode: result.status,
          retMsg: `Bybit tickers API returned HTTP ${result.status}`,
          detail: result.body.slice(0, 500),
        });
        return;
      }

      setCached(cacheKey, 200, result.body, 3_000);
      res.status(200).type('application/json').send(result.body);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error fetching Bybit tickers';
      res.status(502).json({ retCode: -1, retMsg: message });
    }
  });

  // GET /api/bybit/orderbook
  app.get('/api/bybit/orderbook', async (req: Request, res: Response) => {
    const rawSymbol = typeof req.query.symbol === 'string' ? req.query.symbol.toUpperCase().trim() : '';
    const rawLimit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 25;

    if (!rawSymbol || !OPTION_SYMBOL_RE.test(rawSymbol)) {
      res.status(400).json({ retCode: -1, retMsg: 'Valid option symbol is required' });
      return;
    }
    const safeLimit = [1, 25].includes(rawLimit) ? rawLimit : 25;

    const cacheKey = `bybit:ob:${rawSymbol}:${safeLimit}`;
    const cached = getCached(cacheKey);
    if (cached) {
      res.status(cached.status).type('application/json').send(cached.body);
      return;
    }

    try {
      const url = new URL('/v5/market/orderbook', BYBIT_BASE);
      url.searchParams.set('category', 'option');
      url.searchParams.set('symbol', rawSymbol);
      url.searchParams.set('limit', String(safeLimit));

      const result = await fetchJsonWithTimeout(url.toString());
      if (result.status !== 200) {
        res.status(result.status).json({
          retCode: result.status,
          retMsg: `Bybit orderbook API returned HTTP ${result.status}`,
        });
        return;
      }

      setCached(cacheKey, 200, result.body, 2_000);
      res.status(200).type('application/json').send(result.body);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error fetching Bybit orderbook';
      res.status(502).json({ retCode: -1, retMsg: message });
    }
  });

  // Mount Vite middleware in dev, or static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Options Cross Scanner server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
