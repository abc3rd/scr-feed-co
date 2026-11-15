import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createUcpHandler, matchProduct, verifyDelivery } from '../base44/functions/ucpBroker/handler.js';

const SECRET = 'test-secret-0123456789abcdef0123456789abcdef';
const NOW = 1_800_000_000;
const PRODUCTS = [
  { id: 'p1', sku: 'HF-40', name: 'Horse Feed', size: '40 lb', category: 'Horse', location: 'LaBelle', available: 3, reorder_threshold: 10, is_active: true },
  { id: 'p2', sku: 'LP-50', name: 'Layer Pellets', size: '50 lb', category: 'Poultry', location: 'Fort Myers', available: 40, reorder_threshold: 5, is_active: true },
  { id: 'p3', sku: 'HAY-B', name: 'Coastal Hay', size: 'bale', category: 'Hay', location: 'LaBelle', available: 0, reorder_threshold: 4, is_active: true },
  { id: 'p4', sku: 'SF-50', name: 'Sweet Feed', size: '50 lb', category: 'Horse', location: 'LaBelle', available: 9, reorder_threshold: 2, is_active: true },
];

function fixture({ secret = SECRET, deliveries = [] } = {}) {
  const events = [];
  const stored = [...deliveries];
  const entities = {
    Product: { filter: async (q) => { events.push(['Product', 'filter', q]); return PRODUCTS; } },
    UcpDelivery: {
      filter: async (q) => { events.push(['UcpDelivery', 'filter', q]); return stored.filter((d) => d.packet_id === q.packet_id); },
      create: async (data) => { events.push(['UcpDelivery', 'create', data]); stored.push(data); return { id: 'd1', ...data }; },
    },
    Order: { create: async (data) => { events.push(['Order', 'create', data]); return data; } },
  };
  const handler = createUcpHandler({ secret: () => secret, now: () => NOW, createClient: () => ({ asServiceRole: { entities } }) });
  return { handler, events, stored };
}

function sign(body, ts, secret = SECRET) {
  return createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');
}

function delivery(packet, { ts = String(NOW), secret = SECRET, signature, raw } = {}) {
  const body = raw ?? JSON.stringify(packet);
  return new Request('https://scr.syncloudconnect.store/functions/ucpBroker', {
    method: 'POST', body,
    headers: { 'Content-Type': 'application/json', 'X-UCP-Timestamp': ts, 'X-UCP-Signature': signature ?? sign(body, ts, secret) },
  });
}

const packet = (command, params = {}, id = 'pkt_000001') => ({ packet_id: id, version: 'ucp/0.2', command, params, return_route: 'default-inbox' });

test('unsigned, mis-signed, stale and future-dated deliveries are refused before any data access', async () => {
  const p = packet('check_inventory');
  const body = JSON.stringify(p);
  const cases = [
    delivery(p, { signature: '' }),
    delivery(p, { signature: 'z'.repeat(64) }),
    delivery(p, { secret: 'a-different-secret-0123456789abcdef0123' }),
    delivery(p, { ts: String(NOW - 301) }),
    delivery(p, { ts: String(NOW + 301) }),
    delivery(p, { ts: 'yesterday' }),
    new Request('https://x.test', { method: 'POST', body, headers: { 'X-UCP-Timestamp': String(NOW), 'X-UCP-Signature': sign(body.replace('check', 'chuck'), String(NOW)) } }),
  ];
  for (const req of cases) {
    const { handler, events } = fixture();
    const res = await handler(req);
    assert.equal(res.status, 401);
    assert.deepEqual(events, [], 'no entity may be touched for an unverified delivery');
  }
});

test('a tampered body fails verification even with the original signature', async () => {
  const original = JSON.stringify(packet('reorder_feed', { quantity: 2, product: 'horse feed' }));
  const tampered = original.replace('"quantity":2', '"quantity":900');
  const { handler, events } = fixture();
  const res = await handler(delivery(null, { raw: tampered, signature: sign(original, String(NOW)) }));
  assert.equal(res.status, 401);
  assert.deepEqual(events, []);
});

test('an unconfigured or short secret refuses every delivery', async () => {
  for (const secret of ['', 'short']) {
    const { handler, events } = fixture({ secret });
    const res = await handler(delivery(packet('check_inventory'), { secret: secret || 'x' }));
    assert.equal(res.status, 503);
    assert.deepEqual(events, []);
  }
});

test('check_inventory reports low stock per store and records the delivery', async () => {
  const { handler, stored } = fixture();
  const res = await handler(delivery(packet('check_inventory')));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.status, 'completed');
  const labelle = data.result.stores.find((s) => s.location === 'LaBelle');
  assert.deepEqual(labelle.lowStock.map((p) => p.sku).sort(), ['HAY-B', 'HF-40']);
  assert.deepEqual(data.result.stores.find((s) => s.location === 'Fort Myers').lowStock, []);
  assert.equal(stored.length, 1);
});

test('reorder_feed records a restock request and never creates an order', async () => {
  const { handler, events, stored } = fixture();
  const res = await handler(delivery(packet('reorder_feed', { quantity: 6, product: 'layer pellets' })));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.status, 'restock_requested');
  assert.equal(data.result.sku, 'LP-50');
  assert.equal(data.result.quantity, 6);
  assert.match(data.result.message, /Nothing was purchased/);
  assert.equal(stored[0].sku, 'LP-50');
  assert.ok(!events.some(([name]) => name === 'Order'), 'no customer order may be created');
});

test('reorder_feed refuses bad quantities and unknown or ambiguous products', async () => {
  for (const [params, pattern] of [
    [{ quantity: 0, product: 'horse feed' }, /whole number/],
    [{ quantity: -4, product: 'horse feed' }, /whole number/],
    [{ quantity: '10', product: 'horse feed' }, /whole number/],
    [{ quantity: 5000, product: 'horse feed' }, /whole number/],
    [{ quantity: 3, product: 'goat chow' }, /No product matches/],
    [{ quantity: 3, product: 'feed' }, /more than one product/],
  ]) {
    const { handler } = fixture();
    const res = await handler(delivery(packet('reorder_feed', params)));
    assert.equal(res.status, 422);
    assert.match((await res.json()).error, pattern);
  }
});

test('a repeated packet_id returns the stored result and does nothing new', async () => {
  const { handler, events } = fixture({ deliveries: [{ packet_id: 'pkt_000001', command: 'reorder_feed', status: 'restock_requested', result: { sku: 'HF-40' } }] });
  const res = await handler(delivery(packet('reorder_feed', { quantity: 50, product: 'layer pellets' })));
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.duplicate, true);
  assert.equal(data.result.sku, 'HF-40');
  assert.ok(!events.some(([n, op]) => n === 'UcpDelivery' && op === 'create'));
  assert.ok(!events.some(([n]) => n === 'Product'));
});

test('unsupported commands, bad packets and non-POST are refused', async () => {
  const { handler } = fixture();
  assert.equal((await handler(delivery(packet('pay_invoice', { invoice: '2207' })))).status, 422);
  assert.equal((await handler(delivery(null, { raw: '{"packet_id":"x"' }))).status, 400);
  assert.equal((await handler(delivery({ command: 'check_inventory' }))).status, 400);
  assert.equal((await handler(new Request('https://x.test', { method: 'GET' }))).status, 405);
});

test('verifyDelivery matches a known broker-format signature vector', async () => {
  const body = new TextEncoder().encode('{"packet_id":"abc123","command":"check_inventory","params":{}}');
  const ts = '1800000000';
  const signature = createHmac('sha256', SECRET).update(Buffer.concat([Buffer.from(`${ts}.`), Buffer.from(body)])).digest('hex');
  assert.equal(await verifyDelivery({ secret: SECRET, timestamp: ts, signature, body, now: NOW }), null);
});

test('matchProduct prefers the product that covers the most words', () => {
  assert.equal(matchProduct(PRODUCTS, 'sweet feed').product.sku, 'SF-50');
  assert.equal(matchProduct(PRODUCTS, 'hay').product.sku, 'HAY-B');
  assert.ok(matchProduct(PRODUCTS, '').error);
});
