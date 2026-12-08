# Postshelf — LinkedIn Post Organizer

[![CI](https://github.com/HarshitaShibe/Linkedin/actions/workflows/ci.yml/badge.svg)](https://github.com/HarshitaShibe/Linkedin/actions/workflows/ci.yml)

> **Never lose an idea worth keeping.** Save the LinkedIn posts worth keeping, along with articles, research papers, GitHub repositories and YouTube videos. File them into collections, tag them, add your own notes, and find them again.

*"Postshelf" is a working name — see [DECISIONS.md › D-010](docs/DECISIONS.md).*

Postshelf stores **only links and the metadata you write** (titles, notes, tags, collections). It never scrapes or fetches LinkedIn content, never asks for LinkedIn credentials and never reads LinkedIn cookies. Because it keeps the link and not a copy of the post, a post its author deletes can't be opened again, but your title, notes and tags stay.

| Doc | What's in it |
|---|---|
| [PROJECT_STATUS.md](docs/PROJECT_STATUS.md) | What works, what's pending, what needs your input |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | System design, data model, security model |
| [DECISIONS.md](docs/DECISIONS.md) | Technical decisions and their reasons |
| [TEST_REPORT.md](docs/TEST_REPORT.md) | Latest test results |
| [DEVELOPMENT_LOG.md](docs/DEVELOPMENT_LOG.md) | Session-by-session log |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Production setup, deployment and security checklists |
| [UX_AUDIT.md](docs/UX_AUDIT.md) | Product UX audit and the fixes made |

## Features

- **Auth:** email + password, Google sign-in, password reset, protected routes, per-user data isolation (Postgres RLS).
- **Save posts:** paste any LinkedIn post/article URL → validated, normalised, **duplicate-checked live** (share links and feed links of the same post are recognised as one). Title suggested from the URL slug. Custom title, "why it's worth keeping", notes, author, collection, tags, favorite.
- **Collections:** create / rename / recolor / icon / describe / delete (keep or delete posts), move posts between collections, collection-scoped search, recently-accessed collections.
- **Share collections (read-only):** turn on "Anyone with the link" (works signed out; can be reset or turned off), or invite people by email; they accept under **Shared with you**. Private notes and archived posts are never shared.
- **Smart Inbox:** posts saved without a collection wait in the Inbox, with suggested collections and tags based on how you organised similar posts (same author, same website, matching words), each with its reason. File in one click, undo, or mark done.
- **Pinned collections:** pin the collections you use most; they stay at the top of the sidebar and the Overview (pins are personal, even in team workspaces).
- **Advanced search:** operators like `author:"Jane Doe"`, `tag:ai`, `site:arxiv.org`, `in:"Growth ideas"`, `is:favorite`, `has:notes`, `after:2026-01-01`, `"exact phrase"` and `-exclude`; ranked results with stemming, highlighted matches (including in your notes), removable chips and an Advanced form.
- **Workspaces:** shared libraries for research, projects or teams, with their own collections, posts and tags. Invite people as admin, editor or viewer; switch libraries from the sidebar. Your personal library stays private.
- **Notes and discussion in workspaces:** team notes everyone sees, private notes only you see, and a discussion on each post (viewers read, editors and above comment).
- **My Notes:** every note you've written in one place, newest first and searchable. In a workspace, your private notes and the team's notes, labelled.
- **Tags:** create inline while saving, rename, recolor, delete, filter by tag.
- **Find things:** search titles, notes, descriptions and authors; filter by source (LinkedIn, articles and links, papers, GitHub, YouTube), collection, tag, favorites or archive; sort by newest, oldest, title, custom order or recently opened; grid or list view.
- **Productivity:** favorites, archive (with undo), copy link, open on LinkedIn (tracks "recently opened"), keyboard shortcuts (`N` save, `/` search).
- **Link previews:** articles, papers, GitHub repositories, YouTube videos and other sites show their own public preview (image, description, and authors, language and stars, or channel and duration), the same in the extension, library cards and the item page. LinkedIn posts keep only what's in their link.
- **Overview:** paste a link to save it, an Inbox preview, pinned collections, recently saved, continue reading, recent collections and favorites.
- **Your data:** export everything as CSV or JSON, or delete your account and all its data from Settings.
- **Browser extension (Chrome/Edge, MV3):**
  - Right-click any link, selected URL or page → **Save to Postshelf**. The side panel opens with the link filled in → Continue → collection, tags, notes → Save. The toolbar button and Alt+Shift+S also work.
- **Any website:** LinkedIn posts get special handling, but any web link can be saved. Short links (bit.ly, lnkd.in, t.co…) are resolved safely on the server, with the original kept, and tracking parameters are removed.
  - Duplicates are recognised.
  - It connects with one click through a revocable token and stores the link only. See [extension/README.md](extension/README.md).
- **Security:** RLS everywhere, no service-role key at runtime, nonce-based Content-Security-Policy, rate limiting, hashed API tokens.
- **UX:** light/dark/system themes, responsive layout with mobile drawer, skeleton loading states, empty states, toasts, accessible dialogs and forms.

## Tech stack

Next.js 16 (App Router, Server Actions, TypeScript strict) · Tailwind CSS v4 · Supabase (Postgres 17, Auth, RLS) · zod · Vitest + Testing Library · Playwright · GitHub Actions · Vercel.

## Repository layout

```
web/          Next.js app: pages in src/app, UI in src/components, server code in src/server, shared helpers in src/lib
  scripts/    DB type generation and the local demo seed
  tests/      unit (next to the code), integration (tests/integration) and E2E (tests/e2e)
extension/    Chrome / Edge MV3 extension
supabase/     local stack config and SQL migrations
docs/         status, architecture, decisions, test report, log, deployment, UX audit
.github/      CI workflow
```

## Local development

**Prerequisites:** Node.js ≥ 20.9 (22 recommended), Docker Desktop (running), Git.

```powershell
# 1. Start local Supabase (Postgres, Auth, Studio, email catcher). Applies all migrations.
npx supabase start

# 2. Install app dependencies
cd web
npm install

# 3. Configure env: copy the example and paste the URL + publishable key printed by `npx supabase status`
copy .env.example .env.local

# 4. Run the app
npm run dev
```

Open http://localhost:3000. Locally, email confirmation is disabled, so sign-up logs you straight in. Emails (password reset) are caught by Mailpit at http://127.0.0.1:54324. Supabase Studio: http://127.0.0.1:54323.

**Google sign-in locally:** create an OAuth client in Google Cloud (redirect URI `http://127.0.0.1:54321/auth/v1/callback`), set `"enabled": true` for `google` in `supabase/config.jsonc`, export `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` and `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`, then `npx supabase stop && npx supabase start`.

### Useful scripts (run in `web/`)

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` / `npm start` | Production build / serve |
| `npm run typecheck` | Generate route types + `tsc --noEmit` |
| `npm run lint` | ESLint (Next + React Compiler rules) |
| `npm test` | Unit tests |
| `npm run test:integration` | RLS/data-isolation tests against local Supabase (needs `.env.test.local`) |
| `npm run test:e2e` | Playwright end-to-end tests (starts its own dev server on :3100) |
| `npm run test:all` | All of the above |
| `npm run db:types` | Regenerate `src/lib/types/database.ts` from the local DB |

### Testing setup

Integration tests create and delete real users on the **local** stack and need `web/.env.test.local`:

```
SUPABASE_TEST_URL=http://127.0.0.1:54321
SUPABASE_TEST_PUBLISHABLE_KEY=<PUBLISHABLE_KEY from `npx supabase status -o env`>
SUPABASE_TEST_SERVICE_KEY=<SECRET_KEY from `npx supabase status -o env`>   # local only
```

E2E needs the Playwright browser once: `npx playwright install chromium`.

### Database changes

```powershell
npx supabase migration new <name>      # write SQL in supabase/migrations/<timestamp>_<name>.sql
npx supabase db reset                  # re-apply all migrations locally (wipes local data)
cd web; npm run db:types               # regenerate TypeScript types
```

Never edit a migration that has been applied to production — add a new one.

### Browser extension

Load `extension/` unpacked in `chrome://extensions` or `edge://extensions` (Developer mode), click the toolbar icon, then **Connect**. Details are in [extension/README.md](extension/README.md). The extension E2E test loads it automatically. On machines where Playwright's bundled Chromium won't start, use installed Edge:

```powershell
cd web; $env:E2E_EXTENSION_CHANNEL="msedge"; npx playwright test extension
```

To run all E2E tests against a production build, run `npm run build`, then `npx next start -p 3100`, then set `$env:E2E_BASE_URL="http://localhost:3100"` and run `npx playwright test`.

## Deployment

See [DEPLOYMENT.md](docs/DEPLOYMENT.md). Nothing is deployed yet; deployment needs your Supabase + Vercel accounts and explicit go-ahead.

## Legal

Postshelf is an independent product and is not affiliated with, endorsed by, or sponsored by LinkedIn Corporation.
