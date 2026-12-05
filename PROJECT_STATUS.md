# Project status

_Last updated: 2026-12-05 (session 1)_

**Overall:** Phase 1 (Foundation) and Phase 2 (Core web app) are **implemented and tested locally**. Not deployed. Chrome extension not started.

## Nightly review — quick answers

| Check | Status |
|---|---|
| Does the app run locally? | ✅ `npx supabase start` → `cd web; npm run dev` (also `npm run build && npm start`) |
| Is authentication working? | ✅ Email/password sign-up, sign-in, sign-out, protected routes (E2E-tested). Password reset implemented, **not yet E2E-tested**. Google OAuth implemented, **needs your Google credentials to test** |
| Are migrations applied correctly? | ✅ 2 migrations apply cleanly on a fresh local Postgres 17; generated types match the DB |
| Are RLS policies tested? | ✅ 18 integration tests with two real users through the real API |
| Are completed features functional? | ✅ Verified end-to-end in a real browser (Playwright) — see TEST_REPORT |
| Are tests passing? | ✅ 32 unit · 18 integration · 3 E2E (full workflow) · typecheck · lint · production build |
| Is PROJECT_STATUS.md updated? | ✅ This file |
| Blockers needing your input? | ⚠️ See "Decisions / credentials needed" below — none block local development |

## Roadmap

| Phase | Status |
|---|---|
| 1. Foundation — architecture, schema, RLS, auth, structure | ✅ Done |
| 2. Core SaaS — dashboard, save URL, collections, tags, notes, favorites, archive, search, filters, duplicates | ✅ Done |
| 3. Chrome extension (MV3) | ⏳ Designed (ARCHITECTURE.md), not started |
| 4. Production readiness — CI, headers, rate limits, logging done; CSP, monitoring, deploy pending | 🟡 Partial |
| 5. Future — sharing, export, analytics, smart categorisation | ⏳ Not started |

## Feature checklist

**Authentication**
- [x] Sign up / sign in / sign out (email + password)
- [x] Google OAuth (code path implemented; untested without credentials)
- [x] Password recovery (request link → callback → set new password) — implemented, manually unverified
- [x] Protected routes (proxy redirect + server-side `requireUser` + RLS)
- [x] Per-user data isolation (RLS + composite FKs, tested)

**Dashboard** — [x] totals · [x] collections count · [x] recently saved · [x] favorites · [x] quick actions · [x] recently accessed collections

**Save posts** — [x] paste URL · [x] validate · [x] duplicate detection (live + DB-enforced) · [x] custom title (auto-suggested from slug) · [x] description · [x] tags (create inline) · [x] notes · [x] collection · [x] open original

**Collections** — [x] create · [x] rename/edit · [x] delete (keep or delete posts) · [x] move posts · [x] description · [x] collection-scoped search · [x] colors + emoji icons

**Tags** — [x] create · [x] assign many · [x] filter (any-of) · [x] rename/recolor · [x] delete

**Search & filter** — [x] title/notes/description/author search · [x] by collection · [x] by tags · [x] favorites · [x] sort: newest/oldest/title/custom/recently opened · [x] pagination (30/page)

**Productivity** — [x] favorites · [x] archive + undo · [x] notes · [x] copy URL · [x] quick open · [x] keyboard shortcuts

**UX** — [x] light/dark/system · [x] responsive + mobile drawer · [x] skeletons · [x] empty states · [x] toasts · [x] accessible dialogs/forms · [x] error boundaries · [x] 404

**Engineering** — [x] zod validation · [x] server-side authorization · [x] rate limiting · [x] structured logging · [x] migrations · [x] unit/integration/E2E tests · [x] CI workflow (written, **not yet run on GitHub** — no remote) · [x] security headers · [ ] CSP · [ ] error monitoring

## Prioritised task list (next)

1. **Push to GitHub** so CI runs (needs your repo — see below).
2. E2E test for password reset via Mailpit; component tests for the post form.
3. Content-Security-Policy with nonces.
4. Account deletion + data export (JSON/CSV) in Settings — needed for a real SaaS / privacy.
5. Bulk actions (multi-select move/tag/archive/delete).
6. Chrome extension: `api_tokens` table + `/api/v1/posts` route + MV3 extension (popup: collection + tags).
7. Deploy to Vercel + Supabase (after your go-ahead).
8. "All of these tags" filter mode; collection drag-to-reorder.

## Known issues / limitations

- Multi-tag filter uses "any of" semantics (documented in UI).
- Title suggestions for `/pulse/` articles can include the author's name (slug heuristic).
- Custom ordering is per-page (move up/down within the visible page).
- Privacy page is a draft.
- Local dev only: Docker Desktop on this machine hit a stale-socket startup error twice (fixed by renaming `%LOCALAPPDATA%\Docker\run` and `%LOCALAPPDATA%\docker-secrets-engine`, then relaunching). If `supabase start` says it can't reach Docker, that's the fix.

## Decisions / credentials needed from you

1. **Product name & domain** — "LinkedIn" can't be in a product name (trademark). Working name "Postshelf"; change in `web/src/lib/site.ts`. (D-010)
2. **GitHub repository** — create an empty repo (private recommended) and tell me its URL; I'll push and CI will run.
3. **Google OAuth** — a Google Cloud OAuth client (ID + secret) to test Google sign-in.
4. **Deployment go-ahead** — Supabase + Vercel projects (free tiers OK). I won't create accounts or deploy without your explicit approval.
5. **Email sending** — choose an SMTP provider for production auth emails (Resend/Postmark free tiers are fine).
