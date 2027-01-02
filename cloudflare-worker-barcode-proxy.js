/**
 * Free standalone Cloudflare Worker proxy for QuickBarcodeSearch.com
 *
 * Deploy free at https://dash.cloudflare.com -> Workers & Pages -> Create Worker -> Paste this code -> Deploy.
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

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

export default {
  async fetch(request) {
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
      const searchRes = await fetch(
        `https://quickbarcodesearch.com/search-products?product=${encodeURIComponent(q)}`,
        { headers: { 'User-Agent': 'SmartDukaanBarcodeProxy/1.0' } }
      );
      if (!searchRes.ok) {
        return new Response(JSON.stringify({ source: 'QuickBarcodeSearch', results: [] }), {
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        });
      }
      const searchHtml = await searchRes.text();
      const results = parseSearchTable(searchHtml, /^\d{4,}$/.test(q) ? q : '');

      if (results.length > 0 && ALLOWED_DETAIL_REGEX.test(results[0].detailUrl)) {
        const detailRes = await fetch(results[0].detailUrl, {
          headers: { 'User-Agent': 'SmartDukaanBarcodeProxy/1.0' },
        });
        if (detailRes.ok) {
          results[0] = parseDetailPage(await detailRes.text(), results[0]);
        }
      }

      return new Response(JSON.stringify({ source: 'QuickBarcodeSearch', query: q, results }), {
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
