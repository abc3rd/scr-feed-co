# SCR Feed Co. — Base44 Exit Migration

**Status: COMPLETE — live on Brad's sovereign stack (2026-12-09).**

- Live URL: https://scr-feed-co-cloud-connects.vercel.app
- Repo: `abc3rd/scr-feed-co` (main)
- Vercel project: `scr-feed-co` — `prj_zLTGqWsI4ExF5xJepzKUHA0EfeVx` (team cloud-connects)
- Production deployment: `dpl_2hHyCHUMeNjf5CxASHty47gPP2hF` (READY)
- Supabase project: `nrvxfjnpfiuutuuepjxj` (omega-team-room) — same project as the other migrated apps

## What was done

1. **Source recovery** — all 177 files fetched serially through the GitHub
   connector from `abc3rd/scr-feed-co` @ `635109381cc00d39c2f4d334cd681d2f8dd4efe0`.
   No rate limits hit. The live Base44 app was never edited (clone-before-edit).
2. **Supabase tables** (prefix `feedco_`, matching the `helpdesk_` / `syncloud_` /
   `command_` convention): `feedco_customer_consents`, `feedco_customer_profiles`,
   `feedco_orders`, `feedco_products`, `feedco_truck_arrivals`, `feedco_users`.
   Columns mirror `base44/entities/*.jsonc` (including the camelCase columns the
   app reads: `firstName`, `lastName`, `preferredStore`, `memberTier`,
   `holdAmount`, `finalAmount`, `releasedAmount`; jsonb for `favorite_skus`,
   `lines`, `barcodes`). RLS enabled with the platform's permissive policy, same
   as the other migrated apps. Probe insert/delete verified; tables start empty.
3. **Compat client** (`src/api/base44Client.js`) — full rewrite on
   `@supabase/supabase-js`, exposing the identical `base44` surface
   (entities / auth / functions / integrations / app / analytics / appLogs /
   mcp) so no call site changed. `src/lib/app-params.js` rewritten sovereign
   (no `@base44/sdk` import). `vite.config.js` no longer loads the Base44
   plugin. Zero Base44 endpoint references in the built bundle (verified by
   scanning `dist/`).
4. **Auth** — Supabase Auth. Password sign-in and registration work;
   registration confirms by email link (the Register page's second step is now
   a "check your email" panel with a resend button — the project's mail
   template is link-based; `verifyOtp` remains in the compat layer and works
   if the template is ever switched to a code). Password reset uses the
   recovery-session flow. Anonymous visitors are treated as signed-out, not
   as an auth error (public storefront pages stay public). Google sign-in is
   wired in code but the provider is **not enabled** on this Supabase project
   (`external_google_enabled: false`) — see leftovers.
5. **customerApi** — the app's one real server function, reimplemented
   faithfully inside the compat client against the `feedco_*` tables: all 13
   actions (checkout, myQr, yard, order, dashboard, deleteAccount, me,
   updateProfile, saveConsent, member, deliveries, scheduleDelivery,
   setMemberTier, autoScheduleStars) with the original validation, ownership
   and staff checks, error statuses/messages, and response shapes.
   `checkout` still returns the original truthful 503 ("Online payment is not
   connected…"). The member QR token is the same SHA-256 derivation.
   `deleteAccount` anonymizes orders and deletes consents/profiles/profile
   row and signs out; removing the Supabase Auth user record itself needs an
   admin service (see leftovers).
6. **Other server functions** — decisions, nothing faked:
   - `shopifyInventory` — returns the function's own truthful unconfigured
     state (`{ configured: false, stock: {} }`); the app falls back to
     catalog stock. The live Shopify store was NOT touched, per Brad's
     standing order (store intentionally hidden).
   - `assistantChat` — documented leftover (needs a sovereign LLM service +
     rate-limit store; the chat UI shows a clean "not available yet" error).
   - `searchConsolePerformance` — documented leftover (needs Brad's Google
     Search Console access; the page degrades cleanly).
   - `lowStockAlert` — documented leftover (admin/scheduled email; template
     preserved at `base44/emails/LowStockAlert.html`).
   - `Mfa.jsx` / `OAuthConsent.jsx` / `src/lib/authMfa*.js` were unrouted
     dead code in the source app and remain unrouted; the compat `mcp`
     surface fails clearly rather than calling Base44.
7. **Deploy** — Vercel project created on team cloud-connects, env
   `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` set for production +
   preview, SSO deployment protection turned OFF, production deployment
   READY. **Caveat: the Vercel project's git link came back null** (same as
   Omega Command) — pushes do not auto-deploy until someone links the repo
   in the Vercel dashboard.
8. **Supabase Auth allowlist** — appended
   `https://scr-feed-co.omegaui.com/**` and
   `https://scr-feed-co-cloud-connects.vercel.app/**`; all 15 existing
   entries and `site_url` preserved (17 entries total, verified by re-read).

## Verification (live, 2026-12-09)

- Routes `/`, `/login`, `/register`, `/forgot-password`, `/reset-password`,
  `/join`, `/mfa`, `/oauth/consent`, `/dashboard` and an unknown route all
  return 200 with title "SCR Feed Co." (SPA rewrite working).
- CRUD round-trip through the app's own API shape (Supabase REST with the
  anon key): created a test Product, read it, updated it, deleted it;
  table confirmed empty afterwards.
- Auth OTP endpoint validation check with a reserved address and a wrong
  code returned a clean 403 (`otp_expired`) — no email sent, no 500.

## Leftovers for Brad

1. **Base44 data export** — none exists in the migration folder. The
   `feedco_*` tables are empty and ready. Export the Base44 data (customers,
   profiles, orders, products, trucks) from the Base44 dashboard and it can
   be imported; until then the app starts fresh.
2. **IONOS CNAME** for `scr-feed-co.omegaui.com` → Vercel + attach the
   domain in the Vercel project (standing CNAME authorization covers the
   record; not done in this pass — DNS untouched per instructions).
3. **assistantChat service** — small server-side endpoint with Brad's own
   LLM key + a rate-limit store (the Base44 version used Upstash Redis:
   10/60s and 100/24h per user, 500/24h global) before the in-app assistant
   can answer again.
4. **searchConsolePerformance** — needs Brad's Google Search Console OAuth
   access wired to a sovereign service.
5. **lowStockAlert** — needs a scheduled job + mail service on Brad's stack
   (template preserved in the repo).
6. **shopifyInventory** — intentionally NOT wired. Wiring live stock needs
   Brad's explicit decision plus `SHOPIFY_STORE_DOMAIN` /
   `SHOPIFY_ADMIN_TOKEN`; the store stays hidden until he says otherwise.
7. **Google sign-in** — enable the Google provider in Supabase with Brad's
   own OAuth client credentials if he wants the "Continue with Google"
   button to work (it currently cannot complete).
8. **deleteAccount caveat** — full removal of the Supabase Auth user record
   needs a small admin service with the service-role key; the app-side
   deletion (data anonymization + profile removal + sign-out) is complete.
9. **`@base44/sdk` / `@base44/vite-plugin`** remain listed in `package.json`
   dependencies (nothing imports them anymore) — safe to remove in a
   cleanup pass.
