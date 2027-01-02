import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  isAllowedQuickBarcodeDetailUrl,
  parseBarcodeLookupApiResponse,
  parseQuickBarcodeDetailPage,
  parseQuickBarcodeSearchTable,
  type QuickBarcodeRecord,
} from './src/utils/quickBarcodeParser.js';

const PORT = Number(process.env.PORT) || 3000;
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_CACHE_ENTRIES = 500;

interface CachedLookup {
  expiresAt: number;
  source: string;
  results: QuickBarcodeRecord[];
}

const lookupCache = new Map<string, CachedLookup>();

async function fetchTextWithTimeout(url: string, timeoutMs = 8000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; SmartDukaan/1.0; +https://smartdukaan.local)',
        Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
      },
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function searchQuickBarcodeServer(clean: string): Promise<QuickBarcodeRecord[]> {
  const searchUrl = `https://quickbarcodesearch.com/search-products?product=${encodeURIComponent(clean)}`;
  const searchHtml = await fetchTextWithTimeout(searchUrl, 8000);
  if (!searchHtml) return [];

  const rows = parseQuickBarcodeSearchTable(searchHtml, /^\d{4,}$/.test(clean) ? clean : '');

  // Enrich the top match with Specification (e.g. "1000 G"), MRP Price & Photo
  if (rows.length > 0 && rows[0].detailUrl && isAllowedQuickBarcodeDetailUrl(rows[0].detailUrl)) {
    const detailHtml = await fetchTextWithTimeout(rows[0].detailUrl, 6000);
    if (detailHtml) {
      rows[0] = parseQuickBarcodeDetailPage(detailHtml, rows[0]);
    }
  }

  return rows;
}

/**
 * Site 3 fallback via official Barcode Lookup API v3.
 * Only called when BARCODE_LOOKUP_API_KEY is configured in server environment
 * because www.barcodelookup.com blocks automated HTML requests with a Cloudflare challenge.
 */
async function searchBarcodeLookupApiServer(clean: string): Promise<QuickBarcodeRecord[]> {
  const apiKey = (process.env.BARCODE_LOOKUP_API_KEY || '').trim();
  if (!apiKey) return [];

  const digitsOnly = clean.replace(/[\s-]+/g, '');
  const isBarcode = /^\d{7,14}$/.test(digitsOnly);
  const param = isBarcode
    ? `barcode=${encodeURIComponent(digitsOnly)}`
    : `search=${encodeURIComponent(clean)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`https://api.barcodelookup.com/v3/products?${param}&key=${encodeURIComponent(apiKey)}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return [];
    const data: unknown = await res.json();
    return parseBarcodeLookupApiResponse(data, isBarcode ? digitsOnly : '');
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function searchBarcodeSourcesServer(
  rawQuery: string
): Promise<{ source: string; results: QuickBarcodeRecord[] }> {
  const clean = rawQuery.trim().slice(0, 80);
  if (!clean) return { source: 'none', results: [] };

  const cacheKey = clean.toLowerCase();
  const cached = lookupCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { source: cached.source, results: cached.results };
  }

  // Site 2: QuickBarcodeSearch.com
  let source = 'QuickBarcodeSearch';
  let results = await searchQuickBarcodeServer(clean);

  // Site 3: BarcodeLookup.com official API v3 (when key is configured on server)
  if (results.length === 0) {
    const blResults = await searchBarcodeLookupApiServer(clean);
    if (blResults.length > 0) {
      source = 'BarcodeLookup.com';
      results = blResults;
    } else {
      source = 'none';
    }
  }

  if (lookupCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = lookupCache.keys().next().value;
    if (oldestKey) lookupCache.delete(oldestKey);
  }
  lookupCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    source,
    results,
  });

  return { source, results };
}

async function startServer() {
  const app = express();

  app.get('/api/barcode-lookup', async (req, res) => {
    const rawQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!rawQ || rawQ.length > 80) {
      res.status(400).json({ error: 'Provide a valid barcode or product name (1-80 chars).' });
      return;
    }

    try {
      const { source, results } = await searchBarcodeSourcesServer(rawQ);
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.json({ source, query: rawQ, results });
    } catch {
      res.status(502).json({ error: 'Could not reach product lookup services right now.', results: [] });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

void startServer();
