// Sovereign data layer for SCR Feed Co.
// Drop-in replacement for the old @base44/sdk client: the same `base44`
// surface (entities / auth / functions / integrations / app / analytics)
// backed by Brad's own Supabase project (ref nrvxfjnpfiuutuuepjxj).
// No Base44 dependency remains here.
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const TABLE_MAP = {
  "CustomerConsent": "feedco_customer_consents",
  "CustomerProfile": "feedco_customer_profiles",
  "Order": "feedco_orders",
  "Product": "feedco_products",
  "TruckArrival": "feedco_truck_arrivals",
  "User": "feedco_users"
};

const STD = ["id", "created_date", "updated_date", "created_by", "created_by_id"];
const COLUMNS = {
  "CustomerConsent": [...STD, "user_id", "phone", "email", "sms_consent", "email_consent", "source", "recorded_at", "version"],
  "CustomerProfile": [...STD, "user_id", "firstName", "lastName", "email", "phone", "preferredStore", "favorite_skus", "memberTier"],
  "Order": [...STD, "user_id", "status", "location", "fulfillment", "date", "delivery_slot", "holdAmount", "finalAmount", "releasedAmount", "assigned_by", "assigned_at", "lines"],
  "Product": [...STD, "sku", "name", "size", "category", "location", "price_cents", "available", "reorder_threshold", "is_active", "barcodes"],
  "TruckArrival": [...STD, "location", "supplier", "eta", "note", "is_active"],
  "User": [...STD, "email", "full_name", "role"]
};

const cleanPayload = (entity, data) => {
  const allowed = new Set(COLUMNS[entity] || []);
  const out = {};
  for (const [k, v] of Object.entries(data || {})) {
    if (allowed.has(k) && k !== 'id') out[k] = v;
  }
  return out;
};

const applySort = (query, sort) => {
  const s = typeof sort === 'string' && sort ? sort : '-created_date';
  const desc = s.startsWith('-');
  const col = s.replace(/^-/, '');
  return query.order(col, { ascending: !desc });
};

async function currentAuthUser() {
  const { data } = await supabase.auth.getUser();
  return data?.user || null;
}

async function ensureProfile(authUser) {
  const { data: existing } = await supabase
    .from('feedco_users')
    .select('*')
    .eq('id', authUser.id)
    .maybeSingle();
  if (existing) return existing;
  const profile = {
    id: authUser.id,
    email: authUser.email,
    full_name: authUser.user_metadata?.full_name || authUser.user_metadata?.name || '',
    role: 'user',
  };
  const { data: created, error } = await supabase
    .from('feedco_users')
    .insert(profile)
    .select()
    .single();
  if (error) throw error;
  return created;
}

// The signed-in user in the shape the app (and the old Base44 auth.me())
// expects: id / email / role, with the role carried on the profile row.
async function sessionUser() {
  const u = await currentAuthUser();
  if (!u) return null;
  const profile = await ensureProfile(u);
  return { ...profile, id: u.id, email: profile?.email || u.email || '', role: profile?.role || 'user' };
}

function makeEntity(entity) {
  const table = TABLE_MAP[entity];
  return {
    async list(sort, limit) {
      let q = supabase.from(table).select('*');
      q = applySort(q, sort);
      if (limit) q = q.limit(limit);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
    async filter(criteria = {}, sort, limit) {
      const clean = cleanPayload(entity, criteria);
      const filters = { ...clean };
      if (criteria && criteria.id) filters.id = criteria.id;
      let q = supabase.from(table).select('*');
      for (const [k, v] of Object.entries(filters)) {
        if (v === undefined) continue;
        q = q.eq(k, v);
      }
      q = applySort(q, sort);
      if (limit) q = q.limit(limit);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
    async get(id) {
      const { data, error } = await supabase
        .from(table)
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (error) throw error;
      return data || null;
    },
    async create(data) {
      const payload = cleanPayload(entity, data);
      const u = await currentAuthUser();
      if (u) {
        payload.created_by = u.email;
        payload.created_by_id = u.id;
      }
      const { data: row, error } = await supabase
        .from(table)
        .insert(payload)
        .select()
        .single();
      if (error) throw error;
      return row;
    },
    async update(id, data) {
      const payload = cleanPayload(entity, data);
      payload.updated_date = new Date().toISOString();
      const { data: row, error } = await supabase
        .from(table)
        .update(payload)
        .eq('id', id)
        .select()
        .single();
      if (error) throw error;
      return row;
    },
    async delete(id) {
      const { error } = await supabase.from(table).delete().eq('id', id);
      if (error) throw error;
      return { id, deleted: true };
    },
    async deleteMany(criteria = {}) {
      const filters = cleanPayload(entity, criteria);
      let q = supabase.from(table).delete();
      for (const [k, v] of Object.entries(filters)) q = q.eq(k, v);
      const { error } = await q;
      if (error) throw error;
      return { deleted: true };
    },
    async bulkUpdate(rows = []) {
      const out = [];
      for (const row of rows) {
        const { id, ...rest } = row || {};
        if (!id) continue;
        const payload = cleanPayload(entity, rest);
        payload.updated_date = new Date().toISOString();
        const { data: updated, error } = await supabase
          .from(table)
          .update(payload)
          .eq('id', id)
          .select()
          .single();
        if (error) throw error;
        out.push(updated);
      }
      return out;
    },
    subscribe(callback) {
      const channel = supabase
        .channel(`feedco-${table}-${Math.random().toString(36).slice(2, 9)}`)
        .on('postgres_changes', { event: '*', schema: 'public', table }, (payload) => {
          const typeMap = { INSERT: 'create', UPDATE: 'update', DELETE: 'delete' };
          const row = payload.new && Object.keys(payload.new).length ? payload.new : payload.old;
          callback({ type: typeMap[payload.eventType] || 'update', id: row?.id, data: payload.new });
        })
        .subscribe();
      return () => { supabase.removeChannel(channel); };
    },
  };
}

const entities = {};
for (const name of Object.keys(TABLE_MAP)) entities[name] = makeEntity(name);

const auth = {
  async me() {
    const user = await sessionUser();
    if (!user) {
      const err = new Error('Not authenticated');
      err.status = 401;
      throw err;
    }
    return user;
  },
  async isAuthenticated() {
    const { data } = await supabase.auth.getSession();
    return !!data?.session;
  },
  async updateMe(data) {
    const u = await currentAuthUser();
    if (!u) { const e = new Error('Not authenticated'); e.status = 401; throw e; }
    await ensureProfile(u);
    const payload = cleanPayload('User', data);
    payload.updated_date = new Date().toISOString();
    const { data: row, error } = await supabase
      .from('feedco_users')
      .update(payload)
      .eq('id', u.id)
      .select()
      .single();
    if (error) throw error;
    return row;
  },
  async loginViaEmailPassword(email, password) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    if (data?.user) await ensureProfile(data.user);
    return data;
  },
  async loginWithProvider(provider, returnTo) {
    const target = typeof returnTo === 'string' && returnTo.startsWith('/')
      ? returnTo
      : '/';
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: window.location.origin + target },
    });
    if (error) throw error;
    return data;
  },
  async register({ email, password }) {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: window.location.origin + '/login' },
    });
    if (error) throw error;
    return data;
  },
  // Works when the project's mail template carries a code; with the current
  // link-based template the Register page's second step is the email link.
  async verifyOtp({ email, otpCode }) {
    const { data, error } = await supabase.auth.verifyOtp({
      email, token: otpCode, type: 'signup',
    });
    if (error) throw error;
    if (data?.user) await ensureProfile(data.user);
    return {
      access_token: data?.session?.access_token,
      refresh_token: data?.session?.refresh_token,
      user: data?.user,
    };
  },
  async resendOtp(email) {
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: window.location.origin + '/login' },
    });
    if (error) throw error;
    return true;
  },
  // Supabase establishes the session itself on verifyOtp / OAuth return, so
  // there is no separate token to install; kept for call-site compatibility.
  async setToken() {
    const { data } = await supabase.auth.getSession();
    return data?.session || null;
  },
  async resetPasswordRequest(email) {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + '/reset-password',
    });
    if (error) throw error;
    return true;
  },
  // The recovery email link establishes a recovery session on this page
  // (the Supabase client parses it on load); setting the password is an
  // update on that session.
  async resetPassword({ newPassword }) {
    const { data, error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    return data;
  },
  async logout(redirectUrl) {
    await supabase.auth.signOut();
    if (redirectUrl) window.location.href = redirectUrl;
  },
  redirectToLogin(nextUrl) {
    let next = '/';
    try {
      const u = new URL(nextUrl || '/', window.location.origin);
      next = u.pathname + u.search;
    } catch { /* keep '/' */ }
    if (!window.location.pathname.startsWith('/login')) {
      window.location.href = `/login?returnTo=${encodeURIComponent(next)}`;
    }
  },
  async signInWithMagicLink(email) {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin + '/' },
    });
    if (error) throw error;
    return true;
  },
};

// --- customerApi ------------------------------------------------------------
// Sovereign reimplementation of the old Base44 server function
// (base44/functions/customerApi/handler.js), run client-side against the
// feedco_* tables with the same actions, validation, and response shapes.
// Ownership and staff checks from the original are enforced here, exactly
// as they were server-side (the tables use the platform's permissive RLS,
// same as CiOS / Helpdesk / Syncloud / Omega Command).
const STORES = ['LaBelle', 'Fort Myers'];
const TERMINAL = ['Done', 'Cancelled'];
const SLOTS = [
  { id: '08-10', label: '8:00–10:00 AM', starsOnly: true },
  { id: '10-12', label: '10:00 AM–12:00 PM', starsOnly: false },
  { id: '12-14', label: '12:00–2:00 PM', starsOnly: false },
  { id: '14-16', label: '2:00–4:00 PM', starsOnly: false },
];

class ApiFailure extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.response = { status, data: { error: message } };
  }
}
const fail = (status, message) => { throw new ApiFailure(status, message); };
const text = (value, max = 100) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

const customerShape = (user, profile) => ({
  id: user.id, email: profile?.email || user.email || '', phone: profile?.phone || '',
  firstName: profile?.firstName || '', lastName: profile?.lastName || '',
  preferredStore: profile?.preferredStore || STORES[0], card: null,
});
const meShape = (user, profile) => ({
  customer: customerShape(user, profile),
  needsName: !profile?.firstName || !profile?.lastName,
});

async function memberToken(id) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`SCR barn QR v1:${id}`));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function profileFor(userId) {
  const rows = await entities.CustomerProfile.filter({ user_id: userId }, '-created_date', 1);
  return rows[0] || null;
}

function productShape(record) {
  if (!record.sku || !record.name || !Number.isSafeInteger(record.price_cents) || record.price_cents < 0 ||
      !Number.isSafeInteger(record.available) || record.available < 0) {
    fail(503, 'The store catalog needs attention. Please contact the store.');
  }
  return {
    sku: record.sku, name: record.name, size: record.size || '', category: record.category,
    price: record.price_cents / 100, available: record.available, reorderThreshold: record.reorder_threshold || 0,
  };
}

async function customerApi(args = {}) {
  const user = await sessionUser();
  if (!user?.id) fail(401, 'Sign in to continue.');
  const action = args?.action;
  const input = args?.input && typeof args.input === 'object' && !Array.isArray(args.input) ? args.input : {};
  try {
    if (action === 'checkout') fail(503, 'Online payment is not connected. Please contact the store to complete your order.');
    if (action === 'myQr') return { token: await memberToken(user.id) };
    if (action === 'yard') {
      if (user.role !== 'admin') fail(403, 'Staff access is required.');
      const orders = await entities.Order.list('-created_date', 200);
      return { orders: orders.filter((order) => !TERMINAL.includes(order.status)) };
    }
    if (action === 'order') {
      const id = text(input.id, 128);
      if (!/^[a-zA-Z0-9_-]+$/.test(id)) fail(400, 'Invalid order.');
      const order = await entities.Order.get(id);
      if (!order || (order.user_id !== user.id && user.role !== 'admin')) fail(404, 'Order not found.');
      const { user_id, ...details } = order;
      return { order: details };
    }
    if (action === 'dashboard') {
      const location = input.location;
      if (!STORES.includes(location)) fail(400, 'Choose a valid store.');
      const [records, orders, trucks, profile] = await Promise.all([
        entities.Product.filter({ location, is_active: true }, 'name', 500),
        entities.Order.filter({ user_id: user.id, location }, '-created_date', 100),
        entities.TruckArrival.filter({ location, is_active: true }, 'eta', 100),
        profileFor(user.id),
      ]);
      const products = records.map(productShape);
      const bySku = new Map(products.map((p) => [p.sku, p]));
      const recentSkus = new Set(orders.flatMap((o) => o.lines || []).map((line) => line.sku));
      const favorites = new Set(profile?.favorite_skus || []);
      return {
        location, stores: STORES,
        categories: [...new Set(products.map((p) => p.category))].map((name) => ({ name, products: products.filter((p) => p.category === name) })),
        orderAgain: [...recentSkus].map((sku) => bySku.get(sku)).filter(Boolean),
        favorites: products.filter((p) => favorites.has(p.sku)),
        activeOrders: orders.filter((o) => !TERMINAL.includes(o.status)),
        pastOrders: orders.filter((o) => TERMINAL.includes(o.status)),
        trucks: trucks.map(({ id, supplier, eta, note }) => ({ id, supplier, eta, note })),
        checkout: { enabled: false },
      };
    }
    if (action === 'deleteAccount') {
      if (input.confirm !== true) fail(400, 'Confirm account deletion.');
      if (user.role === 'admin') fail(409, 'Transfer store administration before deleting this account.');
      const orders = await entities.Order.filter({ user_id: user.id }, '-created_date', 1000);
      if (orders.length === 1000) fail(409, 'Contact the store to process account deletion.');
      if (orders.some((o) => !TERMINAL.includes(o.status))) fail(409, 'Complete or cancel your active orders before deleting your account.');
      // Preserve store transaction records while removing their account association.
      for (const order of orders) await entities.Order.update(order.id, { user_id: null });
      await entities.CustomerConsent.deleteMany({ user_id: user.id });
      await entities.CustomerProfile.deleteMany({ user_id: user.id });
      await supabase.from('feedco_users').delete().eq('id', user.id);
      await supabase.auth.signOut();
      return { deleted: true };
    }
    const profile = await profileFor(user.id);
    if (action === 'me') return meShape(user, profile);
    if (action === 'updateProfile') {
      const fields = {
        firstName: text(input.firstName), lastName: text(input.lastName), email: text(input.email, 254),
        preferredStore: input.preferredStore,
      };
      if (!fields.firstName || !fields.lastName || !/^\S+@\S+\.\S+$/.test(fields.email) || !STORES.includes(fields.preferredStore)) {
        fail(400, 'Enter your name, email, and preferred store.');
      }
      const updated = profile
        ? await entities.CustomerProfile.update(profile.id, fields)
        : await entities.CustomerProfile.create({ ...fields, user_id: user.id });
      return meShape(user, updated);
    }
    if (action === 'saveConsent') {
      const phone = text(input.phone, 20).replace(/\D/g, '');
      const email = text(input.email, 254);
      if (input.smsConsent !== true && input.emailConsent !== true) fail(400, 'Choose at least one contact preference.');
      if (input.smsConsent === true && !/^\d{10}$/.test(phone)) fail(400, 'Enter a valid mobile number.');
      if (input.emailConsent === true && !/^\S+@\S+\.\S+$/.test(email)) fail(400, 'Enter a valid email address.');
      await entities.CustomerConsent.create({
        user_id: user.id, phone: input.smsConsent === true ? phone : '', email: input.emailConsent === true ? email : '',
        sms_consent: input.smsConsent === true, email_consent: input.emailConsent === true,
        source: text(input.source, 40), recorded_at: new Date().toISOString(), version: '2026-10-12',
      });
      return { saved: true };
    }
    if (action === 'member') {
      // The QR is a selector, never permission to disclose another customer's history.
      if (input.token !== await memberToken(user.id)) fail(404, 'This QR is not linked to your account.');
      const orders = await entities.Order.filter({ user_id: user.id }, '-created_date', 1);
      const last = orders[0] || null;
      return {
        member: { ...customerShape(user, profile), memberTier: profile?.memberTier || 'standard' }, lastOrder: last,
        reorder: last ? { location: last.location, lines: last.lines || [] } : null,
      };
    }
    if (action === 'deliveries') {
      if (user.role !== 'admin') fail(403, 'Staff access is required.');
      const [orders, profiles] = await Promise.all([
        entities.Order.list('-created_date', 500),
        entities.CustomerProfile.list('-created_date', 500),
      ]);
      const byUser = new Map(profiles.map((p) => [p.user_id, p]));
      const list = orders.filter((o) => !TERMINAL.includes(o.status)).map((o) => {
        const p = byUser.get(o.user_id) || null;
        return {
          id: o.id, user_id: o.user_id, status: o.status, location: o.location,
          fulfillment: o.fulfillment, date: o.date || null, delivery_slot: o.delivery_slot || null, lines: o.lines || [],
          assigned_by: o.assigned_by || null, assigned_at: o.assigned_at || null,
          customer: p
            ? { name: `${p.firstName} ${p.lastName}`.trim(), memberTier: p.memberTier || 'standard' }
            : { name: 'Unknown customer', memberTier: 'standard' },
        };
      });
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
      const stats = { autoDeliveries: 0, autoPickups: 0, staffDeliveries: 0, staffPickups: 0 };
      for (const o of orders) {
        if (!o.assigned_at || !o.assigned_by) continue;
        const assignedDate = new Date(o.assigned_at).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
        if (assignedDate !== today) continue;
        if (o.assigned_by === 'auto') {
          if (o.fulfillment === 'delivery') stats.autoDeliveries++;
          else stats.autoPickups++;
        } else if (o.assigned_by === 'staff') {
          if (o.fulfillment === 'delivery') stats.staffDeliveries++;
          else stats.staffPickups++;
        }
      }
      return { deliveries: list, slots: SLOTS, stats };
    }
    if (action === 'scheduleDelivery') {
      if (user.role !== 'admin') fail(403, 'Staff access is required.');
      const id = text(input.id, 128);
      if (!/^[a-zA-Z0-9_-]+$/.test(id)) fail(400, 'Invalid order.');
      const order = await entities.Order.get(id);
      if (!order) fail(404, 'Order not found.');
      const date = text(input.date, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(400, 'Choose a valid delivery date.');
      const slot = SLOTS.find((s) => s.id === text(input.delivery_slot, 16));
      if (!slot) fail(400, 'Choose a valid time slot.');
      await entities.Order.update(id, { date, delivery_slot: slot.id, assigned_by: 'staff', assigned_at: new Date().toISOString() });
      return { scheduled: true };
    }
    if (action === 'setMemberTier') {
      if (user.role !== 'admin') fail(403, 'Staff access is required.');
      const userId = text(input.user_id, 128);
      if (!/^[a-zA-Z0-9_-]+$/.test(userId)) fail(400, 'Invalid customer.');
      const tier = input.memberTier === 'stars' ? 'stars' : 'standard';
      const target = await profileFor(userId);
      if (!target) fail(404, 'Customer profile not found.');
      await entities.CustomerProfile.update(target.id, { memberTier: tier });
      return { updated: true, memberTier: tier };
    }
    if (action === 'autoScheduleStars') {
      if (user.role !== 'admin') fail(403, 'Staff access is required.');
      const [orders, profiles] = await Promise.all([
        entities.Order.list('-created_date', 500),
        entities.CustomerProfile.list('-created_date', 500),
      ]);
      const byUser = new Map(profiles.map((p) => [p.user_id, p]));
      const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
      const nowISO = new Date().toISOString();
      const updates = orders
        .filter((o) => !TERMINAL.includes(o.status) && !o.date)
        .map((o) => {
          const isStars = byUser.get(o.user_id)?.memberTier === 'stars';
          return { id: o.id, date: tomorrow, delivery_slot: isStars ? '08-10' : '10-12', assigned_by: 'auto', assigned_at: nowISO };
        });
      if (updates.length) await entities.Order.bulkUpdate(updates);
      return { assigned: updates.length };
    }
    fail(400, 'Unknown request.');
  } catch (error) {
    if (error instanceof ApiFailure) throw error;
    if (error?.status === 404 || error?.code === 'PGRST116') {
      throw new ApiFailure(404, 'The requested record or store service is unavailable.');
    }
    throw new ApiFailure(503, 'The store service is unavailable. Please try again.');
  }
}

// Functions that ran on Base44's servers with platform secrets have no
// client-side sovereign equivalent; they fail clearly rather than calling
// Base44 or pretending to work. See MIGRATION.md for what each one needs.
const notWiredError = (message) => {
  const err = new Error(message);
  err.status = 503;
  err.response = { status: 503, data: { error: message } };
  return err;
};

const functions = {
  async invoke(name, args) {
    if (name === 'customerApi') return { data: await customerApi(args || {}) };
    if (name === 'shopifyInventory') {
      // Truthful unconfigured state (the function's own response when no
      // Shopify credentials exist): the app falls back to catalog stock.
      // The live Shopify store is intentionally not wired here.
      return { data: { configured: false, stock: {} } };
    }
    if (name === 'assistantChat') {
      throw notWiredError('The assistant is not available yet on this server. Please contact the store for help.');
    }
    if (name === 'searchConsolePerformance') {
      throw notWiredError('Search performance is not connected yet on this server.');
    }
    if (name === 'lowStockAlert') {
      throw notWiredError('Low-stock alerts are not wired yet on the sovereign stack (see MIGRATION.md).');
    }
    throw new Error(`Unknown function: ${name}`);
  },
};

const notWired = (what) => async () => {
  throw new Error(`${what} is not wired yet on the sovereign stack (see MIGRATION.md).`);
};

const integrations = {
  Core: {
    UploadFile: notWired('UploadFile'),
    UploadPrivateFile: notWired('UploadPrivateFile'),
    CreateFileSignedUrl: notWired('CreateFileSignedUrl'),
    InvokeLLM: notWired('InvokeLLM'),
    SendEmail: notWired('SendEmail'),
    SendSMS: notWired('SendSMS'),
    GenerateImage: notWired('GenerateImage'),
    ExtractDataFromUploadedFile: notWired('ExtractDataFromUploadedFile'),
    TranscribeAudio: notWired('TranscribeAudio'),
  },
};

// The OAuthConsent page drives Base44's platform MCP consent flow, which
// has no sovereign equivalent; fail clearly instead of calling Base44.
const mcp = {
  getConsentInfo: notWired('MCP consent'),
  respondToConsent: notWired('MCP consent'),
};

const app = {
  async getPublicSettings() {
    return { id: 'scr-feed-co', public_settings: {} };
  },
};

// Base44's in-app analytics has no sovereign equivalent and is not needed
// by the app; keep it a silent no-op so call sites run clean.
const analytics = { track: async () => {} };
const appLogs = { logUserInApp: async () => {} };

export const base44 = { entities, auth, functions, integrations, mcp, app, analytics, appLogs };
