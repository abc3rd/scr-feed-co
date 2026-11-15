import { base44 } from '@/api/base44Client';
import { shopifyInventory } from '@/functions/shopifyInventory';

export const STORES = ['LaBelle', 'Fort Myers'];
let authLostHandler = null;
export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}
export const onAuthLost = (fn) => { authLostHandler = fn; };
export function clearSession() {
  for (const key of ['scr_refresh_token', 'scr_mock_profile', 'scr_mock_optin']) localStorage.removeItem(key);
  sessionStorage.removeItem('scr_carts');
  base44.auth.logout(new URL('/login', window.location.origin).href);
}
async function invoke(action, input = {}) {
  try {
    const result = await base44.functions.invoke('customerApi', { action, input });
    if (!result.data || typeof result.data !== 'object') throw new ApiError('The store returned an invalid response.', 502);
    return result.data;
  } catch (error) {
    const status = error.response?.status || error.status || 503;
    if (status === 401) authLostHandler?.();
    throw new ApiError(error.response?.data?.error || 'The store service is unavailable. Please try again.', status);
  }
}

// Shopify inventory is cached briefly so repeated dashboard loads don't re-fetch.
let stockCache = { at: 0, data: null };
async function shopifyStock() {
  const now = Date.now();
  if (stockCache.data && now - stockCache.at < 60000) return stockCache.data;
  try {
    const res = await shopifyInventory({});
    stockCache = { at: now, data: res.data?.configured ? res.data.stock : null };
  } catch {
    stockCache = { at: now, data: null };
  }
  return stockCache.data;
}

// Overlays live Shopify stock onto the catalog when available; leaves the catalog
// untouched if Shopify isn't configured or the store name doesn't match a location.
async function withLiveStock(data) {
  const stock = await shopifyStock();
  const bySku = stock && stock[data.location];
  if (!bySku) return data;
  const map = (p) => (bySku[p.sku] == null ? p : { ...p, available: bySku[p.sku] });
  return {
    ...data,
    orderAgain: (data.orderAgain || []).map(map),
    favorites: (data.favorites || []).map(map),
    categories: (data.categories || []).map((c) => ({ ...c, products: (c.products || []).map(map) })),
  };
}

export const api = {
  getMe: () => invoke('me'),
  updateMe: (profile) => invoke('updateProfile', profile),
  getDashboard: async (location) => withLiveStock(await invoke('dashboard', { location })),
  getOrder: (id) => invoke('order', { id }),
  getYard: () => invoke('yard'),
  placeHold: (order) => invoke('checkout', order),
  deleteAccount: () => invoke('deleteAccount', { confirm: true }),
  optIn: (data) => invoke('saveConsent', data),
  getMemberByQr: (token) => invoke('member', { token }),
  getMyQr: () => invoke('myQr'),
  getDeliveries: () => invoke('deliveries'),
  scheduleDelivery: (id, date, delivery_slot) => invoke('scheduleDelivery', { id, date, delivery_slot }),
  autoScheduleStars: () => invoke('autoScheduleStars'),
  setMemberTier: (user_id, memberTier) => invoke('setMemberTier', { user_id, memberTier }),
};