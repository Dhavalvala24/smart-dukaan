/**
 * Free standalone Cloudflare Worker proxy for QuickBarcodeSearch.com + optional BarcodeLookup.com API v3
 *
 * Deploy free at https://dash.cloudflare.com -> Workers & Pages -> Create Worker -> Paste this code -> Deploy.
 * Optional Site 3 (BarcodeLookup.com): in the Worker's Settings -> Variables & Secrets, add a Secret named
 *   BARCODE_LOOKUP_API_KEY
 * Then copy your Worker URL (e.g. https://smart-dukaan-barcode.yourname.workers.dev) and set:
 *   VITE_BARCODE_PROXY_URL=https://smart-dukaan-barcode.yourname.workers.dev
 * in your main Smart Dukaan Cloudflare Pages/Workers environment variables and redeploy.
 */

const ALLOWED_DETAIL_REGEX = /^https:\/\/quickbarcodesearch\.com\/product-details\/[a-zA-Z0-9._-]+$/;

function decodeEntities(input) {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function stripTags(html) {
  return decodeEntities(html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());
}

function parseSearchTable(html, fallbackBarcode) {
  const tableMatch = html.match(/<table[\s\S]*?<\/table>/i);
  if (!tableMatch) return [];
  const tbodyMatch = tableMatch[0].match(/<tbody[\s\S]*?<\/tbody>/i);
  const bodyHtml = tbodyMatch ? tbodyMatch[0] : tableMatch[0];
  const rowMatches = bodyHtml.match(/<tr[\s\S]*?<\/tr>/gi) || [];

  const results = [];
  for (const rowHtml of rowMatches) {
    const cells = rowHtml.match(/<td[\s\S]*?<\/td>/gi);
    if (!cells || cells.length < 4) continue;

    const hrefMatch = rowHtml.match(
      /href=["'](https?:\/\/quickbarcodesearch\.com\/product-details\/[a-zA-Z0-9._-]+|\/product-details\/[a-zA-Z0-9._-]+)["']/i
    );
    let detailUrl = '';
    if (hrefMatch) {
      const raw = hrefMatch[1];
      detailUrl = raw.startsWith('/')
        ? `https://quickbarcodesearch.com${raw}`
        : raw.replace(/^http:\/\//i, 'https://');
      if (!ALLOWED_DETAIL_REGEX.test(detailUrl)) detailUrl = '';
    }

    const barcode = (stripTags(cells[0]) || fallbackBarcode).trim().slice(0, 64);
    const company = stripTags(cells[1]).slice(0, 140);
    const brand = stripTags(cells[2]).slice(0, 80);
    const name = stripTags(cells[3]).slice(0, 140);
    if (!name && !barcode) continue;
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

function parseDetailPage(html, base) {
  const updated = { ...base };
  const rowMatches = html.match(/<tr[\s\S]*?<\/tr>/gi) || [];
  for (const rowHtml of rowMatches) {
    const thMatch = rowHtml.match(/<th[^>]*>([\s\S]*?)<\/th>/i);
    const tdMatch = rowHtml.match(/<td[^>]*>([\s\S]*?)<\/td>/i);
    if (!thMatch || !tdMatch) continue;
    const label = stripTags(thMatch[1]).toLowerCase();
    const val = stripTags(tdMatch[1]);
    if (!val) continue;
    if (label.includes('barcode') || label.includes('upin13')) updated.barcode = val.slice(0, 64);
    else if (label.includes('company')) updated.company = val.slice(0, 140);
    else if (label.includes('brand')) updated.brand = val.slice(0, 80);
    else if (label.includes('product name')) updated.name = val.slice(0, 140);
    else if (label.includes('specification') || label.includes('quantity') || label.includes('weight')) {
      updated.specification = val.slice(0, 40);
    } else if (label.includes('price') || label.includes('mrp')) {
      const numeric = val.replace(/[^0-9.]/g, '');
      if (numeric && parseFloat(numeric) > 0) updated.priceRs = numeric;
    }
  }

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

function parseBarcodeLookupApi(payload, fallbackBarcode) {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.products)) return [];
  const results = [];
  for (const obj of payload.products) {
    if (!obj || typeof obj !== 'object') continue;
    const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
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
        if (typeof img === 'string' && img.trim().startsWith('https://') && img.trim().length <= 500) {
          imageUrl = img.trim();
          break;
        }
      }
    }

    let priceRs = '';
    if (Array.isArray(obj.stores)) {
      for (const store of obj.stores) {
        if (store && typeof store === 'object' && String(store.currency_code || '').toUpperCase() === 'INR') {
          const numeric = String(store.price ?? '').replace(/[^0-9.]/g, '');
          if (numeric && parseFloat(numeric) > 0) {
            priceRs = numeric;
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

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
    if (!q) {
      return new Response(JSON.stringify({ error: 'Missing ?q= barcode or product name', results: [] }), {
        status: 400,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }

    try {
      let source = 'QuickBarcodeSearch';
      let results = [];

      // Site 2: QuickBarcodeSearch.com
      const searchRes = await fetch(
        `https://quickbarcodesearch.com/search-products?product=${encodeURIComponent(q)}`,
        { headers: { 'User-Agent': 'SmartDukaanBarcodeProxy/1.0' } }
      );
      if (searchRes.ok) {
        const searchHtml = await searchRes.text();
        results = parseSearchTable(searchHtml, /^\d{4,}$/.test(q) ? q : '');

        if (results.length > 0 && ALLOWED_DETAIL_REGEX.test(results[0].detailUrl)) {
          const detailRes = await fetch(results[0].detailUrl, {
            headers: { 'User-Agent': 'SmartDukaanBarcodeProxy/1.0' },
          });
          if (detailRes.ok) {
            results[0] = parseDetailPage(await detailRes.text(), results[0]);
          }
        }
      }

      // Site 3: BarcodeLookup.com official API v3 (only when BARCODE_LOOKUP_API_KEY secret is set)
      const apiKey = env && typeof env.BARCODE_LOOKUP_API_KEY === 'string'
        ? env.BARCODE_LOOKUP_API_KEY.trim()
        : '';
      if (results.length === 0 && apiKey) {
        const digitsOnly = q.replace(/[\s-]+/g, '');
        const isBarcode = /^\d{7,14}$/.test(digitsOnly);
        const param = isBarcode
          ? `barcode=${encodeURIComponent(digitsOnly)}`
          : `search=${encodeURIComponent(q)}`;
        const blRes = await fetch(
          `https://api.barcodelookup.com/v3/products?${param}&key=${encodeURIComponent(apiKey)}`,
          { headers: { Accept: 'application/json' } }
        );
        if (blRes.ok) {
          const blData = await blRes.json();
          const blResults = parseBarcodeLookupApi(blData, isBarcode ? digitsOnly : '');
          if (blResults.length > 0) {
            source = 'BarcodeLookup.com';
            results = blResults;
          }
        }
      }

      if (results.length === 0) source = 'none';

      return new Response(JSON.stringify({ source, query: q, results }), {
        headers: {
          ...CORS_HEADERS,
          'Content-Type': 'application/json',
          'Cache-Control': 'public, max-age=300',
        },
      });
    } catch {
      return new Response(JSON.stringify({ error: 'Lookup failed', results: [] }), {
        status: 502,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      });
    }
  },
};
