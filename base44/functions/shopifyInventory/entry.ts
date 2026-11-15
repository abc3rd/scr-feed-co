import { createClientFromRequest } from 'npm:@base44/sdk@0.8.52';
import { secrets } from 'base44:runtime';

const API_VERSION = '2024-10';
const STORE_LOCATIONS = ['LaBelle', 'Fort Myers'];
const MAX_PAGES = 6;

async function pageThrough(url, headers, pick) {
  const out = [];
  let next = url;
  for (let i = 0; i < MAX_PAGES && next; i++) {
    const res = await fetch(next, { headers });
    if (!res.ok) throw new Error(`Shopify responded ${res.status}`);
    const data = await res.json();
    out.push(...pick(data));
    const link = res.headers.get('link') || '';
    const m = link.split(',').find((s) => s.includes('rel="next"'));
    next = m ? m.match(/<([^>]+)>/)?.[1] : null;
  }
  return out;
}

// Bridges the app's stock to Shopify inventory so availability reflects reality.
// Returns { configured, updatedAt, stock: { <locationName>: { <sku>: available } } }.
// When Shopify isn't configured yet, returns { configured: false, stock: {} } so the
// app keeps using the catalog stock it already has.
export default async function (req) {
  try {
    const domain = secrets.get('SHOPIFY_STORE_DOMAIN');
    const token = secrets.get('SHOPIFY_ADMIN_TOKEN');
    if (!domain || !token) return Response.json({ configured: false, stock: {} });

    const headers = { 'X-Shopify-Access-Token': token };
    const base = `https://${domain}/admin/api/${API_VERSION}`;

    const [locations, products] = await Promise.all([
      pageThrough(`${base}/locations.json`, headers, (d) => d.locations || []),
      pageThrough(`${base}/products.json?limit=250&fields=id,variants`, headers, (d) => d.products || []),
    ]);

    const skuByItem = {};
    for (const p of products) {
      for (const v of p.variants || []) {
        if (v.sku && v.inventory_item_id) skuByItem[v.inventory_item_id] = v.sku;
      }
    }

    const chosen = locations.filter((l) => STORE_LOCATIONS.includes(l.name));
    const targets = chosen.length ? chosen : locations;
    const stock = {};
    for (const loc of targets) {
      const levels = await pageThrough(
        `${base}/inventory_levels.json?limit=250&location_ids=${loc.id}`,
        headers,
        (d) => d.inventory_levels || []
      );
      const bySku = {};
      for (const level of levels) {
        const sku = skuByItem[level.inventory_item_id];
        if (sku) bySku[sku] = (bySku[sku] || 0) + (level.available ?? 0);
      }
      stock[loc.name] = bySku;
    }

    return Response.json({ configured: true, updatedAt: new Date().toISOString(), stock });
  } catch (error) {
    return Response.json({ configured: true, error: error.message }, { status: 502 });
  }
}