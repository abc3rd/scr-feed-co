// Receives signed command deliveries from the UCP Command Broker
// (https://broker.syncloudconnect.store, webhook adapter).
//
// Trust model: the broker signs every delivery with HMAC-SHA256 over
// "<timestamp>.<raw body>" using the shared secret UCP_WEBHOOK_SECRET, and
// sends X-UCP-Timestamp and X-UCP-Signature (lowercase hex). Nothing is read
// or written until the signature and timestamp check out. Each packet_id is
// processed at most once; a repeated delivery returns the stored result.
//
// Commands handled here:
//   check_inventory  read-only: low-stock products per store
//   reorder_feed     records a restock request for staff review. It does NOT
//                    purchase anything or create a customer order.
// Every other command is refused with 422.

const STORES = ['LaBelle', 'Fort Myers'];
const MAX_BODY = 32000;
const REPLAY_WINDOW_SECONDS = 300;
const encoder = new TextEncoder();

class ApiFailure extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const respond = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (status, message) => { throw new ApiFailure(status, message); };

async function readRaw(req) {
  const reader = req.body?.getReader();
  if (!reader) fail(400, 'A request body is required.');
  let size = 0;
  const chunks = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) { await reader.cancel(); fail(413, 'The request is too large.'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

async function hmacHex(secret, timestamp, body) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const message = new Uint8Array([...encoder.encode(`${timestamp}.`), ...body]);
  const mac = await crypto.subtle.sign('HMAC', key, message);
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, '0')).join('');
}

function sameHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verifyDelivery({ secret, timestamp, signature, body, now = Date.now() / 1000 }) {
  if (!secret || secret.length < 32) return 'receiver is not configured';
  if (!/^\d{1,12}$/.test(timestamp || '')) return 'bad timestamp';
  if (Math.abs(now - Number(timestamp)) > REPLAY_WINDOW_SECONDS) return 'stale timestamp outside replay window';
  if (!/^[0-9a-f]{64}$/.test(signature || '')) return 'bad signature';
  return sameHex(await hmacHex(secret, timestamp, body), signature) ? null : 'bad signature';
}

const words = (value) => String(value || '').toLowerCase().match(/[a-z0-9]+/g) || [];

// Pick the single active product whose name and size best cover the words the
// customer said. Ambiguous or empty matches are refused rather than guessed.
export function matchProduct(products, phrase) {
  const wanted = new Set(words(phrase));
  if (!wanted.size) return { error: 'No product was named.' };
  const scored = products
    .filter((p) => p.is_active !== false && p.sku && p.name)
    .map((p) => {
      const have = new Set(words(`${p.name} ${p.size || ''} ${p.category || ''}`));
      const hits = [...wanted].filter((w) => have.has(w)).length;
      return { p, score: hits / wanted.size };
    })
    .filter((s) => s.score >= 0.5)
    .sort((a, b) => b.score - a.score);
  if (!scored.length) return { error: `No product matches "${phrase}".` };
  const top = scored.filter((s) => s.score === scored[0].score);
  if (top.length > 1) {
    return { error: `"${phrase}" matches more than one product.`, candidates: top.slice(0, 5).map((s) => ({ sku: s.p.sku, name: s.p.name, size: s.p.size || '', location: s.p.location })) };
  }
  return { product: scored[0].p };
}

async function checkInventory(admin) {
  const products = await admin.entities.Product.filter({ is_active: true }, 'name', 1000);
  const low = products.filter((p) => Number.isSafeInteger(p.available) && p.available <= (p.reorder_threshold || 0));
  return {
    status: 'completed',
    result: {
      stores: STORES.map((location) => ({
        location,
        lowStock: low.filter((p) => p.location === location).map((p) => ({ sku: p.sku, name: p.name, size: p.size || '', available: p.available, reorderThreshold: p.reorder_threshold || 0 })),
      })),
      checked: products.length,
    },
  };
}

async function reorderFeed(admin, params) {
  const quantity = params.quantity;
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000) return { status: 'rejected', error: 'Quantity must be a whole number from 1 to 1000.' };
  const products = await admin.entities.Product.filter({ is_active: true }, 'name', 1000);
  const match = matchProduct(products, params.product);
  if (match.error) return { status: 'rejected', error: match.error, result: match.candidates ? { candidates: match.candidates } : undefined };
  const p = match.product;
  return {
    status: 'restock_requested', location: p.location, sku: p.sku, quantity,
    result: { message: `Restock request recorded for staff review: ${quantity} x ${p.name}${p.size ? ` (${p.size})` : ''} at ${p.location}. Nothing was purchased.`, sku: p.sku, name: p.name, location: p.location, available: p.available, quantity },
  };
}

const COMMANDS = { check_inventory: checkInventory, reorder_feed: reorderFeed };

export function createUcpHandler({ secret, createClient, now }) {
  return async function ucpBroker(req) {
    if (req.method !== 'POST') return respond({ error: 'Use POST.' }, 405);
    try {
      const body = await readRaw(req);
      const problem = await verifyDelivery({
        secret: secret(), timestamp: req.headers.get('x-ucp-timestamp'), signature: req.headers.get('x-ucp-signature'), body,
        now: now ? now() : Date.now() / 1000,
      });
      if (problem === 'receiver is not configured') fail(503, 'This store has not been connected to the broker yet.');
      if (problem) fail(401, 'Delivery could not be verified.');

      let packet;
      try { packet = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body)); } catch { fail(400, 'Invalid packet.'); }
      const packetId = typeof packet?.packet_id === 'string' ? packet.packet_id : '';
      if (!/^[A-Za-z0-9_-]{6,128}$/.test(packetId)) fail(400, 'Invalid packet.');
      const command = typeof packet.command === 'string' ? packet.command : '';
      const params = packet.params && typeof packet.params === 'object' && !Array.isArray(packet.params) ? packet.params : {};

      const admin = createClient(req).asServiceRole;
      const prior = (await admin.entities.UcpDelivery.filter({ packet_id: packetId }, '-created_date', 1))[0];
      if (prior) return respond({ packet_id: packetId, command: prior.command, status: prior.status, result: prior.result || null, duplicate: true });

      const run = COMMANDS[command];
      if (!run) return respond({ packet_id: packetId, command, status: 'rejected', error: `Command "${command}" is not supported by SCR.` }, 422);
      const outcome = await run(admin, params);
      const record = { packet_id: packetId, command, params, status: outcome.status, result: outcome.result || (outcome.error ? { error: outcome.error } : {}) };
      for (const key of ['location', 'sku', 'quantity']) if (outcome[key] !== undefined) record[key] = outcome[key];
      await admin.entities.UcpDelivery.create(record);
      const status = outcome.status === 'rejected' ? 422 : 200;
      return respond({ packet_id: packetId, command, status: outcome.status, result: outcome.result || null, error: outcome.error }, status);
    } catch (error) {
      if (error instanceof ApiFailure) return respond({ error: error.message }, error.status);
      console.error('ucpBroker failed', error?.message || error);
      return respond({ error: 'The store could not process this command.' }, 500);
    }
  };
}
