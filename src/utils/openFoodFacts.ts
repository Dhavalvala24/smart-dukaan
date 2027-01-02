import type { ProductUnit } from '../types/models';
import { getCategoryImage } from './assets';
import { formatTitleCase, type QuickBarcodeRecord } from './quickBarcodeParser';

export interface OpenFoodFactsProduct {
  barcode: string;
  name: string;
  brand: string;
  quantityText: string;
  categoryName: string;
  unit: ProductUnit;
  imageUrl: string;
  rawCategories: string;
  source: string;
  mrpRs?: string;
}

export const QUICK_BARCODE_SEARCH_URL = 'https://quickbarcodesearch.com/';
export const BARCODE_LOOKUP_URL = 'https://www.barcodelookup.com/';

export function getQuickBarcodeSearchUrl(queryOrBarcode: string): string {
  const clean = queryOrBarcode.trim();
  if (!clean) return QUICK_BARCODE_SEARCH_URL;
  return `https://quickbarcodesearch.com/search-products?product=${encodeURIComponent(clean)}`;
}

export function getBarcodeLookupUrl(queryOrBarcode: string): string {
  const digits = queryOrBarcode.trim().replace(/[\s-]+/g, '');
  if (!digits || !/^\d{4,18}$/.test(digits)) return BARCODE_LOOKUP_URL;
  return `https://www.barcodelookup.com/${digits}`;
}

const OFF_SOURCES = [
  { label: 'Open Food Facts', baseUrl: 'https://world.openfoodfacts.org' },
  { label: 'Open Beauty Facts', baseUrl: 'https://world.openbeautyfacts.org' },
  { label: 'Open Products Facts', baseUrl: 'https://world.openproductsfacts.org' },
] as const;

interface RawOFFProduct {
  code?: string;
  product_name?: string;
  product_name_en?: string;
  brands?: string;
  quantity?: string;
  categories?: string;
  categories_tags?: string[];
  image_front_small_url?: string;
  image_url?: string;
}

const OFF_FIELDS =
  'code,product_name,product_name_en,brands,quantity,categories,categories_tags,image_front_small_url,image_url';

const barcodeCache = new Map<string, OpenFoodFactsProduct | null>();
const searchCache = new Map<string, OpenFoodFactsProduct[]>();

function mapCategory(rawCategories: string, tags: string[] = []): string {
  const haystack = `${rawCategories} ${tags.join(' ')}`.toLowerCase();
  if (/milk|dairy|butter|cheese|paneer|curd|yogurt|ghee|cream/.test(haystack)) return 'Dairy';
  if (/spice|masala|turmeric|chilli|pepper|coriander|cumin|condiment|sauce|ketchup|pickle/.test(haystack)) {
    return 'Spices';
  }
  if (/tea|coffee|juice|soda|cola|beverage|drink|water|energy drink|squash/.test(haystack)) {
    return 'Beverages';
  }
  if (/biscuit|cookie|wafer|rusk|cracker|cake|bakery|bread/.test(haystack)) return 'Biscuits & Bakery';
  if (/chip|crisp|namkeen|snack|bhujia|chocolate|candy|confection|sweet|noodle|pasta/.test(haystack)) {
    return 'Snacks';
  }
  if (/soap|shampoo|toothpaste|personal care|hygiene|cosmetic|deodorant|lotion|detergent|cleaning/.test(haystack)) {
    return 'Household & Care';
  }
  if (/oil|ghee|rice|wheat|flour|atta|dal|pulse|lentil|sugar|salt|grain|cereal|pasta/.test(haystack)) {
    return 'Grocery';
  }
  return 'Grocery';
}

function parseUnit(quantityText: string): ProductUnit {
  const q = quantityText.toLowerCase().trim();
  if (!q) return 'PCS';
  if (/\b(kg|kilogram|kilo)\b/.test(q)) return 'KG';
  if (/\b(ml|millilitre|milliliter)\b/.test(q)) return 'ML';
  if (/\b(l|ltr|litre|liter|litres|liters)\b/.test(q)) return 'Litre';
  if (/\b(g|gm|gms|gram|grams)\b/.test(q)) return 'G';
  if (/\b(bottle|btl)\b/.test(q)) return 'Bottle';
  if (/\b(box|carton)\b/.test(q)) return 'Box';
  if (/\b(pack|packet|pouch|sachet|pkt)\b/.test(q)) return 'Packet';
  if (/\b(dozen|dz)\b/.test(q)) return 'Dozen';
  if (/\b(bundle)\b/.test(q)) return 'Bundle';
  return 'PCS';
}

function safeImageUrl(raw: RawOFFProduct, fallbackCategory: string): string {
  const candidate = (raw.image_front_small_url || raw.image_url || '').trim();
  if (candidate.startsWith('https://') && candidate.length <= 500) {
    return candidate;
  }
  return getCategoryImage(fallbackCategory);
}

function normalizeOFFProduct(
  raw: RawOFFProduct,
  fallbackCode = '',
  source = 'Open Food Facts'
): OpenFoodFactsProduct | null {
  const barcode = (raw.code || fallbackCode || '').trim().slice(0, 64);
  const rawName = (raw.product_name_en || raw.product_name || '').trim();
  if (!rawName && !barcode) return null;

  const brand = (raw.brands || '').split(',')[0].trim().slice(0, 80);
  const quantityText = (raw.quantity || '').trim().slice(0, 40);
  const rawCategories = (raw.categories || '').trim();
  const categoryName = mapCategory(rawCategories, raw.categories_tags || []).slice(0, 60);
  const unit = parseUnit(quantityText);

  // Compose a readable product name (include pack size if not already present)
  let displayName = rawName || brand || `Product ${barcode}`;
  if (
    quantityText &&
    !displayName.toLowerCase().includes(quantityText.toLowerCase().replace(/\s+/g, '')) &&
    !displayName.toLowerCase().includes(quantityText.toLowerCase())
  ) {
    displayName = `${displayName} ${quantityText}`;
  }
  displayName = displayName.trim().slice(0, 140);

  return {
    barcode,
    name: displayName,
    brand,
    quantityText,
    categoryName,
    unit,
    imageUrl: safeImageUrl(raw, categoryName),
    rawCategories,
    source,
  };
}

async function fetchBarcodeFromSource(
  baseUrl: string,
  sourceLabel: string,
  cleanBarcode: string
): Promise<OpenFoodFactsProduct | null> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 7000);
  try {
    const url = `${baseUrl}/api/v2/product/${encodeURIComponent(
      cleanBarcode
    )}.json?fields=${encodeURIComponent(OFF_FIELDS)}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = (await res.json()) as { status?: number; product?: RawOFFProduct };
    if (data.status !== 1 || !data.product) return null;
    return normalizeOFFProduct(data.product, cleanBarcode, sourceLabel);
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Fallback lookup against:
 *  - Site 2: https://quickbarcodesearch.com/search-products?product=...
 *  - Site 3: https://api.barcodelookup.com/v3/products (when BARCODE_LOOKUP_API_KEY is configured server-side)
 * Routes through our proxy (/api/barcode-lookup in dev/Node, or VITE_BARCODE_PROXY_URL
 * pointing to the free Cloudflare Worker proxy in production) to avoid CORS & keep keys private.
 */
async function fetchFromProxyFallback(
  queryOrBarcode: string
): Promise<OpenFoodFactsProduct[]> {
  const clean = queryOrBarcode.trim();
  if (!clean) return [];

  const envProxy = (
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_BARCODE_PROXY_URL || ''
  )
    .trim()
    .replace(/\/+$/, '');
  const endpoint = envProxy
    ? `${envProxy}?q=${encodeURIComponent(clean)}`
    : `/api/barcode-lookup?q=${encodeURIComponent(clean)}`;

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 14000);
  try {
    const res = await fetch(endpoint, { signal: controller.signal });
    if (!res.ok) return [];

    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return [];

    const payload = (await res.json()) as { source?: string; results?: QuickBarcodeRecord[] };
    const rows = Array.isArray(payload.results) ? payload.results : [];
    const fallbackSource =
      payload.source && payload.source !== 'none' ? payload.source : 'QuickBarcodeSearch';

    return rows
      .map((rec): OpenFoodFactsProduct | null => {
        const baseName = formatTitleCase(rec.name || rec.brand || '');
        if (!baseName) return null;
        const spec = (rec.specification || '').trim();
        let displayName = baseName;
        if (
          spec &&
          !displayName.toLowerCase().includes(spec.toLowerCase().replace(/\s+/g, '')) &&
          !displayName.toLowerCase().includes(spec.toLowerCase())
        ) {
          displayName = `${displayName} ${spec}`;
        }
        displayName = displayName.trim().slice(0, 140);

        const brand = formatTitleCase(rec.brand || '').slice(0, 80);
        const categoryName = mapCategory(
          `${rec.category || ''} ${displayName} ${brand} ${rec.company || ''}`
        ).slice(0, 60);
        const unit = parseUnit(spec || displayName);
        const imageUrl =
          rec.imageUrl && rec.imageUrl.startsWith('https://') && rec.imageUrl.length <= 500
            ? rec.imageUrl
            : getCategoryImage(categoryName);

        return {
          barcode: (rec.barcode || clean).trim().slice(0, 64),
          name: displayName,
          brand,
          quantityText: spec,
          categoryName,
          unit,
          imageUrl,
          rawCategories: rec.category || rec.company || '',
          source: rec.source || fallbackSource,
          mrpRs: rec.priceRs || undefined,
        };
      })
      .filter((item): item is OpenFoodFactsProduct => item !== null);
  } catch {
    return [];
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Look up a single product by barcode across all 3 sites:
 * 1) Open Food Facts (+ Open Beauty Facts + Open Products Facts)
 * 2) QuickBarcodeSearch.com
 * 3) BarcodeLookup.com (official API v3 via server secret when configured)
 */
export async function lookupOpenFoodFactsByBarcode(
  barcode: string
): Promise<OpenFoodFactsProduct | null> {
  const clean = barcode.trim().replace(/[\s-]+/g, '');
  if (!clean || clean.length < 4) return null;

  if (barcodeCache.has(clean)) {
    return barcodeCache.get(clean) ?? null;
  }

  for (const src of OFF_SOURCES) {
    const hit = await fetchBarcodeFromSource(src.baseUrl, src.label, clean);
    if (hit) {
      barcodeCache.set(clean, hit);
      return hit;
    }
  }

  const proxyHits = await fetchFromProxyFallback(clean);
  if (proxyHits.length > 0) {
    barcodeCache.set(clean, proxyHits[0]);
    return proxyHits[0];
  }

  barcodeCache.set(clean, null);
  return null;
}

/**
 * Search products by name/brand across Open Food Facts, then fall back to
 * Open Beauty Facts & Open Products Facts when no results are found.
 * Call ONLY on explicit user submit (button/Enter) to respect rate limits.
 */
export async function searchOpenFoodFacts(
  query: string
): Promise<OpenFoodFactsProduct[]> {
  const clean = query.trim();
  if (!clean) return [];

  // If the user typed a pure barcode number, do a direct multi-source barcode lookup first
  if (/^\d{8,14}$/.test(clean.replace(/[\s-]+/g, ''))) {
    const hit = await lookupOpenFoodFactsByBarcode(clean);
    return hit ? [hit] : [];
  }

  const cacheKey = clean.toLowerCase();
  if (searchCache.has(cacheKey)) {
    return searchCache.get(cacheKey) ?? [];
  }

  let anyOk = false;
  for (const src of OFF_SOURCES) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8500);
    try {
      const url = `${src.baseUrl}/cgi/search.pl?search_terms=${encodeURIComponent(
        clean
      )}&search_simple=1&action=process&json=1&page_size=15&fields=${encodeURIComponent(
        OFF_FIELDS
      )}`;
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) continue;
      anyOk = true;
      const data = (await res.json()) as { products?: RawOFFProduct[] };
      const mapped = (data.products || [])
        .map((item) => normalizeOFFProduct(item, '', src.label))
        .filter((item): item is OpenFoodFactsProduct => item !== null && Boolean(item.name));

      if (mapped.length > 0) {
        searchCache.set(cacheKey, mapped);
        return mapped;
      }
    } catch {
      // Fall through to the next open database
    } finally {
      window.clearTimeout(timer);
    }
  }

  const proxyHits = await fetchFromProxyFallback(clean);
  if (proxyHits.length > 0) {
    searchCache.set(cacheKey, proxyHits);
    return proxyHits;
  }

  if (!anyOk) {
    throw new Error('Could not reach product databases right now. Please try again.');
  }

  searchCache.set(cacheKey, []);
  return [];
}
