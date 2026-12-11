# Development log

## Session 1 — 2026-12-05

**Goal:** go from an empty folder to a working, tested web MVP (foundation + core features).

### Completed
- Repo set up as a monorepo (`supabase/`, `web/`), git initialised.
- Next.js 16.5 + React 19 + TypeScript strict + Tailwind v4 scaffold; Cache Components disabled (D-007); security headers.
- Supabase local stack configured (auth redirect URLs, min password 8, Google provider via env vars).
- Migrations: schema with RLS, composite FKs, constraints, indexes, trigram search, profile trigger, `set_post_tags`, `dashboard_stats`; Postgres-backed rate limiter.
- Auth: email/password sign-up/in/out, Google OAuth button, forgot/reset password, `/auth/callback` + `/auth/confirm`, proxy session refresh & route gating, open-redirect protection.
- Core app: dashboard, all posts / favorites / archive / unsorted views, post detail, collections (list, page, CRUD, colors, icons), tags manager, settings (profile, theme, privacy), landing page, privacy draft, 404, error boundaries, loading skeletons.
- Save/edit post dialog with live URL validation + duplicate detection, slug-based title suggestion, inline tag creation, collection select, favorite.
- Post actions: favorite (optimistic), archive with undo, move, delete with confirm, copy link, open (tracks last opened), custom ordering.
- Search + filters + sort + pagination via URL params (shareable/bookmarkable).
- Tests: 32 unit, 18 RLS integration, 3 E2E; CI workflow; docs.

### Files created
- `supabase/config.jsonc`, `supabase/migrations/20261205000001_initial_schema.sql`, `…000002_rate_limiting.sql`
- `web/src/proxy.ts`, `web/src/lib/*`, `web/src/server/*`, `web/src/components/{ui,app,auth}/*`, `web/src/app/**`
- `web/tests/integration/rls.test.ts`, `web/tests/e2e/core-flows.spec.ts`, `web/vitest.config.mts`, `web/playwright.config.ts`
- `.github/workflows/ci.yml`, `web/.env.example`, root docs (README, ARCHITECTURE, DECISIONS, PROJECT_STATUS, TEST_REPORT, DEPLOYMENT, this file)

### Tests executed
See TEST_REPORT.md — all suites green (typecheck, lint, 32 unit, 18 integration, 3 E2E, production build).

### Issues hit
- Docker Desktop failed to start (stale AF_UNIX socket files it couldn't delete). Fixed by renaming `%LOCALAPPDATA%\Docker\run` and `%LOCALAPPDATA%\docker-secrets-engine` and relaunching.
- Later in the session I stopped processes listening on the E2E/preview ports by PID without checking their names; one belonged to Docker Desktop, which then exited. Restarted it; no data lost (Supabase data lives in a Docker volume). Lesson: stop only processes I started, by name.

### Next recommended steps
See PROJECT_STATUS.md › Prioritised task list.

## Session 2 — 2026-12-05

**Goal:** finish the privacy and security work and build the Chrome extension (phase 3).

### Completed
- Password reset E2E via Mailpit (reset flow now verified, not just implemented).
- Data export (CSV/JSON, `/api/export`) and self-service account deletion (`delete_my_account()`), both in Settings.
- Content-Security-Policy with a per-request nonce generated in `proxy.ts` (`'strict-dynamic'`), nonce passed to next-themes' inline script.
- Personal API tokens (`api_tokens`, hashed, revocable, max 10) and token-authenticated SECURITY DEFINER functions; `/api/v1/me`, `/api/v1/posts/lookup`, `/api/v1/posts`.
- `/extension/connect` page (allow-listed extension IDs) and Settings → Browser extension token management.
- MV3 extension in `extension/`: popup (connect / form / duplicate / not-a-post / saved / error), context menu, Alt+Shift+S, fixed dev ID via manifest `key`, icons.
- `npm run db:types` made safe (`scripts/gen-db-types.mjs`); `.gitattributes` for LF line endings.

### Files created
- `supabase/migrations/20261206000001_account_deletion.sql`, `…000002_api_tokens.sql`
- `web/src/lib/{export,csp,extension}.ts`, `web/src/server/api-v1.ts`, `web/src/server/actions/tokens.ts`
- `web/src/app/api/export/route.ts`, `web/src/app/api/v1/**`, `web/src/app/(app)/extension/connect/page.tsx`
- `web/src/components/app/{api-tokens,connect-extension}.tsx`
- `web/src/lib/{export,csp}.test.ts`, `web/tests/integration/api-tokens.test.ts`, `web/tests/e2e/{password-reset,account,security,extension}.spec.ts`
- `extension/**` (manifest, background, popup, api client, config, icons, README)

### Tests executed
Typecheck, lint, 38 unit, 29 integration, production build, 9/9 E2E against `next start` (see TEST_REPORT.md). Pushed to GitHub (HarshitaShibe/postshelf), and the first CI run passed: both jobs, including the extension E2E on Linux.

### Issues hit
- Docker Desktop stale sockets again at session start (same fix as session 1).
- Playwright's bundled Chromium (chromium-1255) won't launch on this Windows Insider build ("side-by-side configuration is incorrect", even after reinstalling). The headless shell used by the other specs works. The extension spec can run on installed Edge via `E2E_EXTENSION_CHANNEL=msedge`; CI keeps the bundled Chromium.
- `com.docker.backend` also listens on 127.0.0.1:3100. Next listens on localhost too and E2E works, but I now check that a process is `node` before stopping anything.

### Next recommended steps
See PROJECT_STATUS.md › Prioritised task list.

### Session 2, later: right-click → side panel
- You first asked for a Save button inside every LinkedIn post. I flagged that LinkedIn's policy bans extensions that change its pages, and you chose a right-click menu with a side panel instead (D-021).
- Context menu "Save to Postshelf" on post/article links only. It opens the side panel with that exact URL; the flow is URL step → Continue → existing organise/save form.
- The toolbar popup is unchanged. Extension E2E extended (side panel handover, edit, save, library sync); all 9 E2E pass.
- Also: `web/.env.local` had been overwritten with the example placeholders, so I restored the local publishable key.

### Session 2, later: right-click on any website, short-link resolution
- Fixed a hydration error on the dashboard. The server formats dates and numbers in en-IN and the browser in en-US: the `<time>` element now uses `suppressHydrationWarning`, and counts use a fixed `en-US` format.
- Universal right-click menu (link, selected URL, page), on every http(s) site (D-021).
- Any http(s) link can be saved (D-022). Migration `20261207000001`: relaxed URL check, `original_url`, URL in search text, `api_save_post(p_original_url)`, `api_consume_rate_limit`.
- Server-side short-link resolver with SSRF protection (D-023). Tracking parameters removed from a known list; redirect wrappers unwrapped offline.
- Web form, post card and detail page, and extension panel show the destination of a resolved short link, the site, and warnings.
- Your screenshots showed the old extension (popup window, "Not a LinkedIn post"), so the extension needs a reload in `chrome://extensions`.
- Tests: 67 unit, 31 integration, 10 E2E passing.
- A leftover `next start` from an earlier session was serving old code on :3100; I stopped it (after checking that it was node).

### Session 2, later: universal right-click with LinkedIn post detection (D-024)
- `contexts: ["all"]`, priority link → image → video/player → selected URL → LinkedIn post → page (`extension/src/capture.js`).
- Read-only content script `extension/src/linkedin-post.js`. The panel shows "Finding the post…" and a source hint; a fallback popup window opens if the side panel can't.
- YouTube embed URLs are converted to watch URLs.
- Fixed a wrong-post detection bug found by the mock-feed E2E test.
- Tests: 76 unit, 31 integration, 11 E2E.

## 2026-12-05 (session 2, later): shareable collections
- Ignored extension-added attributes on `<body>` (Grammarly hydration warning).
- Designed sharing to leave RLS on `collections`/`saved_posts` untouched: new `collection_share_links`, `collection_invites`, `collection_members` tables, plus SECURITY DEFINER functions that check access and return only the shared fields (D-025).
- Built the Share dialog, `/s/[token]`, `/shared` and `/shared/[id]`; added `/s/` to the proxy's public paths.
- First integration run failed on test setup (a bulk insert with mixed columns sends nulls for missing ones); fixed the test. The E2E first failed because the link switch only flips after the server answers; the test now clicks and waits for the link.
- All suites green: 80 unit, 45 integration, 12 E2E, build.

## 2026-12-05 (session 2, later): workspaces
- Chose to keep the personal library as-is and add workspaces beside it, rather than converting every library into a workspace. That avoids rewriting working code: the personal policies only gained `workspace_id IS NULL`, and the existing tests pass unchanged (D-026).
- Workspace rows are owned by the workspace owner (set by a trigger), so the composite foreign keys still hold. A guard trigger blocks cross-library moves and references.
- The first migration run failed: PL/pgSQL doesn't short-circuit `AND`, so the guard read `collection_id` on tables without it. Fixed with nested IFs, and reapplied the function locally.
- App: a `getCurrentSpace()` cookie preference with a membership check, and an `inSpace()` filter on every list, count and duplicate query. Creates set `workspace_id`; personal-only export and extension API.
- UI: switcher, workspace form, Members & settings, workspace invitations on Shared with you, and role-gated controls.
- The E2E needed two locator fixes (duplicate text matches); the app behaved correctly.

## 2026-12-05 (session 2, later): Smart Inbox
- Read the roadmap's definition ("organise newly saved posts"). AI is postponed, so I made it rule-based with visible reasons (D-027).
- A trigger keeps `in_inbox` consistent for every save path. The backfill keeps `updated_at` untouched by disabling that trigger during the update.
- The suggestion engine is a pure module with unit tests; the server feeds it the library's 1,000 most recent organised posts.
- Inbox page with per-post File/Done and Undo, Mark all as done, and a sidebar count. All posts now uses a library icon; the inbox icon belongs to Inbox.
- E2E fixes: the form's option is "Unsorted"; same-website suggestions are expected; the mouse must leave the toast area.

## 2026-12-05 (session 2, later): Advanced Search
- Parser and formatter (pure, unit-tested); a weighted `search_tsv` column; `search_posts()` (SECURITY INVOKER, so RLS applies) with every filter and sort, and a `_like()` escape.
- `listPosts` sends any query with criteria to `search_posts`, then loads rows in rank order; plain lists are unchanged.
- UI: chips, Advanced form, tips, highlighting and note excerpts; "Best match" sort when there's text.
- The full E2E run exposed a timing flake (typing during a navigation), now fixed. A later run hit ENOSPC because the disk was full; I freed regenerable build output and flagged it to you.

## 2026-12-05/06 (session 2, later): UX audit and fixes
- Audited the real app with a seeded demo library in the browser (desktop and mobile), plus simulated network failure, and wrote `UX_AUDIT.md`.
- Fixed the top five in priority order. Each one was tested by hand in the app, then by automated tests.
- Found while fixing:
  - Undoing a bulk move didn't return posts to the inbox (fixed: the undo snapshot records inbox membership).
  - A workspace privacy notice was hidden behind "More details" (fixed).
  - The native `<dialog>` stole focus from `autoFocus` fields in every dialog (fixed centrally with `data-autofocus`).

## 2026-12-06: Pinned collections
- Added a `collection_pins` table with RLS, `setCollectionPinned`, pins loaded with collections, a pin toggle on cards and the collection page, and a Pinned section on the Overview.
- Tests: 5 integration tests and an extended E2E spec.
- The disk filled up during an E2E run. I cleared the dev server's own cache and restarted it.

## 2026-12-06: Personal notes + collaboration
- Added `post_private_notes` and `post_comments` (migration `20261214000001`) with RLS, column grants and guard triggers, server actions, and the post-page UI: Team notes, My private notes and Discussion.
- The same migration tightens `collection_pins` grants to exactly what its policies use.
- The demo seed now adds a teammate, a "Research group" workspace with a discussion and a private note.
- The new E2E spec caught that private-note upserts were refused by the column grants; they're now update-then-insert.
- Tests: 11 integration tests and a three-user E2E spec.

## 2026-12-06: Clean-up, repo layout and error scan
- **Bug fixed (D-032):** "Could not create a token." on the extension connect page. Cause: I reset the local database to reproduce a CI failure, which deleted every local account; the browser kept a valid token for a deleted account. The app now ends such sessions with a clear message. E2E: a second window is signed out after the account is deleted in the first.
- **Repo layout:** the project docs moved to `docs/`; the README has a repository layout section and links to the UX audit.
- **Removed:** the `/terms` public path (no such page or link), an unused exported type, and local test output. The tagline now comes from `lib/site.ts`, so a rename changes it everywhere.
- **Error scan:**
  - Every page is error-free in the browser console.
  - No unused source files.
  - npm audit: 0 vulnerabilities.
  - All extension scripts parse.
  - All server-log errors traced to the deleted-account session above.
- Also: Claude co-author lines were removed from the whole git history at your request (force-pushed); CI is green on the rewritten history.

## 2026-12-07: LinkedIn-first product refinement (D-033)
- **Direction:** LinkedIn stays the starting point; Postshelf is the place for everything worth keeping. New tagline, landing copy and README. Navigation now reads Overview and Library, and counters say "items".
- **Overview:** a quick-save field replaces the four stat tiles (paste a link and the save dialog opens with it). A one-line summary replaces the totals, and an Inbox preview lists the newest three items.
- **Library:** source filter (LinkedIn, articles and links, papers, GitHub, YouTube) backed by a generated `source` column (migration `20261215000001`, also in search). There's a grid/list toggle remembered in a cookie, a source badge on every card, and the collection shown as a chip.
- **Post page:** a source badge, and a plain statement that Postshelf keeps the link and your notes, not a copy of the post.
- **Bug caught by tests:** the new generated column made every bookkeeping update count as an edit. The "last edited" trigger now ignores it.
- **Docker:** Docker Desktop hit the stale-socket start-up failure again. It was fixed the same way as before (rename `Docker\run` and `docker-secrets-engine`).
- Tests: 4 unit, 3 integration and 1 E2E spec added. Seven existing E2E specs were updated for the new wording.

## 2026-12-07: My Notes (D-034)
- New `/notes` page and a "My Notes" sidebar link. It lists every note you've written, newest first, with search. In a workspace it shows your private notes and the team notes, labelled, with a filter.
- `getNotes` in `server/queries.ts` runs under RLS; there's no schema change.
- Tests: E2E checks in the library and collaboration specs, including that another member's private note never shows.

## 2026-12-07: Extension popup redesign (D-035)
- New popup look in the web app's design tokens, with light and dark modes: preview card, refined title field, collection selector with colour marks, tag chips, collapsible notes, a save button with spinner, success, duplicate and error states, a Library shortcut, and Disconnect in a footer menu.
- `extension/src/preview.js` holds the pure preview and tag helpers. The extension API, permissions and side-panel flow are unchanged.
- Fixed in passing: the `hidden` attribute lost to `display` rules in the new CSS (the "Add a note" button stayed visible). A global `[hidden]` rule fixes it.
- Tests: 10 unit tests for the helpers. The extension E2E now covers the preview, chips (comma, Enter, duplicates, Backspace, remove button), collapsed notes, the empty-title error, Ctrl+Enter save and the expired-connection message. It saves screenshots of the form, the website preview and the saved state.

## 2026-12-07: New collection from the extension popup (D-036)
- `POST /api/v1/collections` and `api_create_collection` (migration `20261216000001`): personal library only, rate-limited, returns an existing same-named collection instead of duplicating it.
- Popup: "+" beside the collection picker opens an inline name field; Enter creates and selects it, Escape cancels; errors are shown inline.
- Tests: 2 integration tests for the function; the extension E2E creates, reuses and cancels collections and checks the saved item is in the new one. Screenshot `popup-new-collection.png`.

## 2026-12-08: Popup redesign, saving from LinkedIn pages, link previews (D-037)
- **Popup:** new Saved and Already-saved layouts (compact check, title, source label, one primary button), no ↗ arrows, text-only Library link, friendlier "can't be saved" state.
- **LinkedIn pages that aren't a post:** the popup names the page (feed, profile, company…) and lists the posts on screen. The content script answers `postshelf:posts-in-view` with IDs and positions only. One post goes straight to the form; none gives guidance plus a paste field; messaging pages are never asked; an unreachable tab gets reload advice. Nothing is added to LinkedIn (you chose this over injected buttons).
- **Link previews:** `server/safe-fetch.ts` (guarded GET with a capped body), `server/link-metadata.ts` (GitHub API, YouTube oEmbed, citation tags, Open Graph / JSON-LD, 15-minute cache), and `lib/link-preview.ts` (parsing, validation, the facts line). Migration `20261217000001` adds `preview` and `preview_fetched_at` and `api_set_post_preview`. New `GET /api/v1/posts/preview`; `lookup` also returns `source`. Library cards, the detail page (with Refresh preview) and the popup all show the same preview.
- **Checked by hand against real pages:** github.com/vercel/next.js, a YouTube video, arXiv abstract and PDF, a Nature article, The Verge, MDN, overreacted.io. LinkedIn and localhost were refused. Paper authors read "Last, First" from citation tags; they're now shown as "First Last".
- **Bug caught in the browser:** a second `label` declaration stopped the popup module from loading (`node --check` doesn't catch it); renamed.
- **Tests:** unit tests for the parser, SSRF rules, fetchers, display components and popup helpers (+34); 5 integration tests; extension E2E for feed, company, profile, messaging, unreachable tab, invalid link, already saved, success label, and no arrows.

## 2026-12-08: Clean icons, page images, deep scan
- **Popup:** the preview icon is a clean source glyph (as in the web app) instead of a favicon or letter.
- **Images:** GitHub items show the repository's own social image. Older items get previews in the background in the Library and on the Overview (`backfillPreviews`, `PreviewBackfill`).
- **Local environment:** Docker Desktop stopped (stale sockets, fixed as before). Then Windows reserved ports 54266–54665, which blocked Supabase. Fixed by reserving 54320–54329 for local use: `netsh int ipv4 add excludedportrange`, run in an admin shell with WinNAT stopped.
- **Deep scan:** unit, integration, E2E, typecheck, lint, build; `npm audit` (0 vulnerabilities); browser console clean on the new pages; manual review of the fetcher, parsers, popup and content script. Fixed: the privacy page now says preview images load from their own site, and the extension README no longer mentions tab icons. Editor folders are ignored anywhere in the repo.

## 2026-12-08: README, demo walkthrough, repository name
- The README is rewritten around a ten-step demo walkthrough with real screenshots in `docs/images/`. `web/scripts/readme-screenshots.mjs` captures them from the local app and the extension (local only). The demo seed now uses real public links (arXiv, GitHub, YouTube, MDN) so their previews show, plus two filed posts so the Inbox has suggestions.
- The repository is renamed from `Linkedin` to `postshelf` (GitHub redirects the old URL).
- Popup: Edge's dropdown arrow on the tag field is hidden. Tag suggestions still appear as you type.
- Extension README: the toolbar section describes the plain source icon, not the site's icon or initial.

## 2026-12-11: ready for a public launch on vercel.app
- Target: public launch on a free `vercel.app` address, with no custom domain (your choice).
- **`extension/build.mjs`** builds the store zip for a production origin. Only that origin is allowed, the dev key is removed, and the build fails if any file still mentions a local address. `--keep-key` makes a build to try unpacked. The source folder isn't changed.
- **`.github/workflows/backup.yml`** makes a nightly database dump: roles, schema, data and auth accounts. It's encrypted with AES-256 before upload, because the repository is public, and kept for 30 days. It does nothing until its two secrets exist.
- **`docs/DEPLOYMENT.md`** is rewritten as a step-by-step launch guide for this setup. It covers email without a domain (Gmail app password or Brevo; Resend needs a domain) and Google sign-in on a `vercel.app` address. Correction: Chrome can't install from the Edge store, though Edge can install from the Chrome Web Store.
- **`docs/STORE_LISTING.md`** has the store texts, permission reasons and privacy answers. **`web/scripts/store-images.mjs`** makes the 1280×800 screenshots and the 440×280 promo tile.
