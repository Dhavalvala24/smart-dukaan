export interface QuickBarcodeRecord {
  barcode: string;
  company: string;
  brand: string;
  name: string;
  specification: string;
  priceRs: string;
  imageUrl: string;
  detailUrl: string;
  category?: string;
  source?: string;
}

const ALLOWED_DETAIL_PREFIX = 'https://quickbarcodesearch.com/product-details/';
const ALLOWED_DETAIL_REGEX = /^https:\/\/quickbarcodesearch\.com\/product-details\/[a-zA-Z0-9._-]+$/;

function decodeEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 && code < 1114111
        ? String.fromCodePoint(code)
        : '';
    });
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());
}

export function isAllowedQuickBarcodeDetailUrl(url: string): boolean {
  const clean = url.trim();
  return clean.startsWith(ALLOWED_DETAIL_PREFIX) && ALLOWED_DETAIL_REGEX.test(clean);
}

/**
 * Safely parse the HTML results table returned by:
 * https://quickbarcodesearch.com/search-products?product=<barcode>
 */
export function parseQuickBarcodeSearchTable(
  html: string,
  fallbackBarcode = ''
): QuickBarcodeRecord[] {
  const tableMatch = html.match(/<table[\s\S]*?<\/table>/i);
  if (!tableMatch) return [];

  const tbodyMatch = tableMatch[0].match(/<tbody[\s\S]*?<\/tbody>/i);
  const bodyHtml = tbodyMatch ? tbodyMatch[0] : tableMatch[0];
  const rowMatches = bodyHtml.match(/<tr[\s\S]*?<\/tr>/gi) || [];

  const results: QuickBarcodeRecord[] = [];
  for (const rowHtml of rowMatches) {
    const cells = rowHtml.match(/<td[\s\S]*?<\/td>/gi);
    if (!cells || cells.length < 4) continue;

    const hrefMatch = rowHtml.match(
      /href=["'](https?:\/\/quickbarcodesearch\.com\/product-details\/[a-zA-Z0-9._-]+|\/product-details\/[a-zA-Z0-9._-]+)["']/i
    );
    let detailUrl = '';
    if (hrefMatch) {
      const rawHref = hrefMatch[1];
      detailUrl = rawHref.startsWith('/')
        ? `https://quickbarcodesearch.com${rawHref}`
        : rawHref.replace(/^http:\/\//i, 'https://');
      if (!isAllowedQuickBarcodeDetailUrl(detailUrl)) {
        detailUrl = '';
      }
    }

    const barcode = (stripTags(cells[0]) || fallbackBarcode).trim().slice(0, 64);
    const company = stripTags(cells[1]).slice(0, 140);
    const brand = stripTags(cells[2]).slice(0, 80);
    const name = stripTags(cells[3]).slice(0, 140);

    if (!name && !barcode) continue;
    // Skip empty placeholder rows like "No records found"
    if (/no\s+(records?|results?|products?)\s+found/i.test(`${barcode} ${company} ${brand} ${name}`)) {
      continue;
    }

    results.push({
      barcode,
      company,
      brand,
      name: name || brand || `Product ${barcode}`,
      specification: '',
      priceRs: '',
      imageUrl: '',
      detailUrl,
      source: 'QuickBarcodeSearch',
    });

    if (results.length >= 12) break;
  }

  return results;
}

/**
 * Safely enrich a QuickBarcodeRecord from its product-details page
 * (extracts Specification like "1000 G", Price/MRP if present, and product photo).
 */
export function parseQuickBarcodeDetailPage(
  html: string,
  base: QuickBarcodeRecord
): QuickBarcodeRecord {
  const updated: QuickBarcodeRecord = { ...base };

  const rowMatches = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  for (const rowHtml of rowMatches) {
    const thMatch = rowHtml.match(/<th[^>]*>([\s\S]*?)<\/th>/i);
    const tdMatch = rowHtml.match(/<td[^>]*>([\s\S]*?)<\/td>/i);
    if (!thMatch || !tdMatch) continue;

    const label = stripTags(thMatch[1]).toLowerCase();
    const val = stripTags(tdMatch[1]);
    if (!val) continue;

    if (label.includes('barcode') || label.includes('upin13')) {
      updated.barcode = val.slice(0, 64);
    } else if (label.includes('company')) {
      updated.company = val.slice(0, 140);
    } else if (label.includes('brand')) {
      updated.brand = val.slice(0, 80);
    } else if (label.includes('product name')) {
      updated.name = val.slice(0, 140);
    } else if (label.includes('specification') || label.includes('quantity') || label.includes('weight')) {
      updated.specification = val.slice(0, 40);
    } else if (label.includes('price') || label.includes('mrp')) {
      const numeric = val.replace(/[^0-9.]/g, '');
      if (numeric && parseFloat(numeric) > 0) {
        updated.priceRs = numeric;
      }
    }
  }

  // Extract product image inside main content section (ignoring site logo)
  const mainSection = html.match(/<section[^>]*class=["'][^"']*s-styles[^"']*["'][\s\S]*?<\/section>/i);
  if (mainSection) {
    const imgMatches = mainSection[0].match(/<img[^>]+src=["']([^"']+)["']/gi) || [];
    for (const imgTag of imgMatches) {
      const srcMatch = imgTag.match(/src=["']([^"']+)["']/i);
      if (!srcMatch) continue;
      let src = srcMatch[1].trim();
      if (/logo-qbs|front-end\/images/i.test(src)) continue;
      if (src.startsWith('/')) src = `https://quickbarcodesearch.com${src}`;
      if (src.startsWith('https://') && src.length <= 500) {
        updated.imageUrl = src;
        break;
      }
    }
  }

  return updated;
}

export function formatTitleCase(text: string): string {
  const clean = text.trim();
  if (!clean) return '';
  // Only convert ALL-CAPS strings to readable Title Case
  if (clean === clean.toUpperCase() && /[A-Z]/.test(clean)) {
    return clean.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return clean;
}

/**
 * Safely parse the JSON response returned by the official Barcode Lookup API v3:
 * https://api.barcodelookup.com/v3/products
 */
export function parseBarcodeLookupApiResponse(
  payload: unknown,
  fallbackBarcode = ''
): QuickBarcodeRecord[] {
  if (!payload || typeof payload !== 'object') return [];
  const rawProducts = (payload as { products?: unknown }).products;
  if (!Array.isArray(rawProducts)) return [];

  const results: QuickBarcodeRecord[] = [];
  for (const item of rawProducts) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

    const barcode = (str(obj.barcode_number, 64) || fallbackBarcode).trim().slice(0, 64);
    const name = str(obj.title, 140) || str(obj.product_name, 140);
    const brand = str(obj.brand, 80);
    const company = str(obj.manufacturer, 140);
    const specification = str(obj.size, 40) || str(obj.weight, 40);
    const category = str(obj.category, 140);

    if (!name && !barcode) continue;

    let imageUrl = '';
    if (Array.isArray(obj.images)) {
      for (const img of obj.images) {
        if (typeof img === 'string') {
          const cleanImg = img.trim();
          if (cleanImg.startsWith('https://') && cleanImg.length <= 500) {
            imageUrl = cleanImg;
            break;
          }
        }
      }
    }

    let priceRs = '';
    if (Array.isArray(obj.stores)) {
      for (const store of obj.stores) {
        if (!store || typeof store !== 'object') continue;
        const sObj = store as Record<string, unknown>;
        const currency = typeof sObj.currency_code === 'string' ? sObj.currency_code.toUpperCase() : '';
        if (currency === 'INR') {
          const rawPrice = String(sObj.price ?? '').replace(/[^0-9.]/g, '');
          if (rawPrice && parseFloat(rawPrice) > 0) {
            priceRs = rawPrice;
            break;
          }
        }
      }
    }

    results.push({
      barcode,
      company,
      brand,
      name: name || brand || `Product ${barcode}`,
      specification,
      priceRs,
      imageUrl,
      detailUrl: '',
      category,
      source: 'BarcodeLookup.com',
    });

    if (results.length >= 12) break;
  }

  return results;
}
