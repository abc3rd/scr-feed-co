// Sovereign app params. SCR Feed Co. runs on Brad's own Supabase project;
// there is no Base44 app id, token, or functions version anymore. Kept as a
// module because a few call sites import it; the compat client reads its
// connection from the VITE_SUPABASE_* env vars instead.
export const appParams = {
  appId: 'scr-feed-co',
  token: null,
  functionsVersion: null,
  appBaseUrl: typeof window !== 'undefined' ? window.location.origin : '',
};
