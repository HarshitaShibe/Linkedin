# Deployment guide (Vercel + Supabase)

> Nothing has been deployed. Every step below that creates accounts, projects, or costs is for **you** to run or explicitly approve. Both Supabase and Vercel have free tiers that cover an MVP.

## 1. Supabase (production project)

1. Create a project at supabase.com (choose a region near your users, e.g. Mumbai `ap-south-1`). Save the database password in a password manager.
2. Link and push migrations from the repo root:
   ```powershell
   npx supabase login
   npx supabase link --project-ref <your-project-ref>
   npx supabase db push          # applies supabase/migrations/* in order
   ```
3. **Auth → URL configuration**
   - Site URL: `https://<your-domain>`
   - Redirect URLs: `https://<your-domain>/**` (and `https://*-<team>.vercel.app/**` if you want preview deployments to sign in)
4. **Auth → Providers → Email:** keep *Confirm email* **on**. Set minimum password length to 8.
5. **Auth → Providers → Google:** create an OAuth client in Google Cloud Console (type *Web*), authorised redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`; paste client ID/secret into Supabase.
6. **Auth → Email templates** (recommended, avoids PKCE cross-device issues): change the links to
   - Confirm signup: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email`
   - Reset password: `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`
7. **Auth → SMTP:** the built-in sender is heavily rate-limited (a few emails/hour). Configure a real SMTP provider (Resend, Postmark, SES) before launch.
8. **Backups:** free tier has daily backups with short retention; Pro adds PITR. Decide before you have real users (see "Decisions needed").

## 2. Vercel

1. Import the GitHub repo. **Root directory: `web`**. Framework: Next.js (auto).
2. Environment variables (Production, and Preview if wanted):
   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | `https://<project-ref>.supabase.co` |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | publishable (anon) key |
   | `NEXT_PUBLIC_SITE_URL` | `https://<your-domain>` |
   | `NEXT_PUBLIC_EXTENSION_IDS` | Chrome Web Store ID of the published extension (comma-separated if several). Defaults to the dev ID. |

   Do **not** add the service-role/secret key — the app doesn't use it.

   Link previews (D-037) make outbound HTTPS requests from the server functions to the saved sites, GitHub's API and YouTube's oEmbed. Vercel allows this by default. GitHub's anonymous API limit is 60 requests an hour per server IP; when it's hit, previews fall back to the repository page's own tags.
3. Deploy. Then add your domain under *Settings → Domains* and point DNS (A/CNAME) as Vercel instructs. Update Supabase Site URL/redirects to the final domain.

## 3. Browser extension

Follow [extension/README.md › Before publishing](../extension/README.md#before-publishing):
- Put the production origin in `extension/src/config.js` and `manifest.json` (`host_permissions`, `externally_connectable`).
- Drop the localhost entries and the `key` field.
- Upload the extension to the Chrome Web Store. The developer account has a one-time fee, so it needs your approval.
- Put the store ID in `NEXT_PUBLIC_EXTENSION_IDS`.

## 4. Post-deploy smoke test

- [ ] Landing page loads over HTTPS; security headers present (`curl -I`).
- [ ] Sign up with email → confirmation email arrives → link signs you in.
- [ ] Google sign-in works.
- [ ] Password reset email → link → new password works.
- [ ] Save a post, duplicate warning on re-save, collection, tag, search, favorite, archive, delete.
- [ ] Second account cannot see first account's data (open a post URL from account A in account B → 404).
- [ ] No CSP violations in the browser console on landing, login, dashboard.
- [ ] Settings → export CSV/JSON downloads; delete account works on a throwaway account.
- [ ] Extension: connect → save → duplicate → revoke in Settings → popup asks to reconnect.

## Deployment checklist

- [x] CI green on `main` (typecheck, lint, unit, build, RLS integration, E2E)
- [ ] `npx supabase db push` succeeded; `npx supabase migration list` shows local = remote
- [ ] Env vars set in Vercel for Production
- [ ] Supabase Site URL + redirect URLs set to the production domain
- [ ] Email confirmation on; custom SMTP configured
- [ ] Google OAuth consent screen published (otherwise only test users can sign in)
- [ ] Final product name + domain chosen (D-010)
- [ ] Privacy policy reviewed (current page is a draft)

## Security checklist

- [x] RLS enabled on every table; owner-only policies; `anon` grants revoked
- [x] Composite FKs prevent cross-user references
- [x] No service-role key in app runtime or client bundle
- [x] All writes validated server-side (zod) and by DB constraints
- [x] Session verified with `getClaims()` (JWT signature check), never `getSession()` on the server
- [x] Open-redirect protection on all `next=` parameters
- [x] Auth errors don't reveal whether an email is registered
- [x] Per-user rate limits on writes (Postgres-backed); Supabase Auth rate limits on auth endpoints
- [x] Security headers: HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy
- [x] Structured logs exclude URLs, notes, tokens
- [x] Content-Security-Policy with per-request nonces and `'strict-dynamic'` (E2E-checked: zero violations)
- [x] Extension API tokens hashed, revocable, rate-limited; extension ID allowlist + origin binding
- [ ] Supabase "Leaked password protection" (Pro plan feature) — decide
- [ ] Enable Supabase MFA (optional) and a support/abuse contact
- [ ] Error monitoring (e.g. Sentry) — decide
