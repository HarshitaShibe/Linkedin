# Project status

_Last updated: 2026-12-06 (session 2)_

**Overall:** Phases 1–3 are **implemented and tested locally**: the web app, the token API and the Chrome/Edge MV3 extension. Not deployed. Code is on GitHub (https://github.com/HarshitaShibe/postshelf, **public**); CI is green ([first run](https://github.com/HarshitaShibe/postshelf/actions/runs/47519374755)).

## Nightly review: quick answers

| Check | Status |
|---|---|
| Does the app run locally? | ✅ `npx supabase start`, then `cd web; npm run dev` (also `npm run build && npm start`) |
| Is authentication working? | ✅ Sign-up, sign-in, sign-out, protected routes and password reset (email link through Mailpit) are all E2E-tested. Google OAuth is implemented but **needs your Google credentials to test** |
| Are migrations applied correctly? | ✅ 14 migrations apply cleanly on a fresh local Postgres 17, and the generated types match the DB |
| Are RLS policies tested? | ✅ 92 integration tests with real users through the real API (RLS, account deletion, API tokens, sharing, workspaces, pins, private notes and discussion, link source) |
| Are completed features functional? | ✅ Verified end-to-end in a real browser, including the real extension loaded into Edge (see TEST_REPORT) |
| Are tests passing? | ✅ 154 unit · 99 integration · 18 E2E (incl. link previews, saving from LinkedIn feed/profile/company pages, and the redesigned popup states) · typecheck · lint · build |
| Is PROJECT_STATUS.md updated? | ✅ This file |
| Blockers needing your input? | ⚠️ See "Decisions / credentials needed" below. None of them block local development |

## Roadmap

| Phase | Status |
|---|---|
| 1. Foundation: architecture, schema, RLS, auth, structure | ✅ Done |
| 2. Core SaaS: dashboard, save URL, collections, tags, notes, favorites, archive, search, filters, duplicates | ✅ Done |
| 3. Chrome extension (MV3): token API + popup with collection/tags + context menu | ✅ Done (local; store listing pending a domain) |
| 4. Production readiness: CI, headers, **CSP with nonces**, rate limits and logging are done; monitoring and deploy are pending | 🟡 Mostly done |
| 5. Future: **export**, **account deletion**, **read-only sharing** and **workspaces with roles** and **Smart Inbox** and **Advanced Search** are done; analytics and smart categorisation are not started | 🟡 Started |

## Session 2: what was added

- **Password reset E2E**: forgot password → Mailpit email → link → new password → sign in. The response to an unknown email is neutral.
- **Settings → Export your data** as CSV (spreadsheet-safe: BOM, CRLF, formula-injection guard) or JSON, via `/api/export` (session-only, rate-limited).
- **Settings → Delete account**: type DELETE to confirm. `delete_my_account()` removes the user and everything they own (cascades).
- **Content-Security-Policy with a per-request nonce** (`'strict-dynamic'`, no `unsafe-inline` scripts). E2E-checked to cause zero violations.
- **Personal API tokens**: hashed (SHA-256), shown once, max 10 per user, revocable in Settings → Browser extension.
- **`/api/v1`** (`me`, `posts/lookup`, `posts`): token-authenticated. Each call is authorised in Postgres by SECURITY DEFINER functions scoped to the token's owner. No service-role key.
- **Extension** (`extension/`):
  - Connects through `/extension/connect`, which works only for allow-listed extension IDs and binds the token to its origin.
  - Popup: title, collection, tags, notes; duplicate detection across URL forms; explains non-post pages and accepts a pasted URL.
  - Right-click "Save link / Save this post", Alt+Shift+S, Disconnect.
  - Permissions: `activeTab`, `storage`, `contextMenus` only.

## Feature checklist

**Authentication**
- [x] Sign up / sign in / sign out (email + password)
- [x] Google OAuth (code path implemented; untested without credentials)
- [x] Password recovery (E2E-tested with Mailpit)
- [x] Protected routes (proxy redirect + server-side `requireUser` + RLS)
- [x] Per-user data isolation (RLS + composite FKs, tested)
- [x] Account deletion

**Dashboard** — [x] totals · [x] collections count · [x] recently saved · [x] favorites · [x] quick actions · [x] recently accessed collections

**Save posts** — [x] paste URL · [x] validate · [x] duplicate detection (live + DB-enforced) · [x] custom title (auto-suggested from slug) · [x] description · [x] tags (create inline) · [x] notes · [x] collection · [x] open original

**Collections** — [x] create · [x] rename/edit · [x] delete (keep or delete posts) · [x] move posts · [x] description · [x] collection-scoped search · [x] colors + emoji icons

**Tags** — [x] create · [x] assign many · [x] filter (any-of) · [x] rename/recolor · [x] delete

**Search & filter** — [x] title/notes/description/author search · [x] by collection · [x] by tags · [x] favorites · [x] sort: newest/oldest/title/custom/recently opened · [x] pagination (30/page)

**Productivity** — [x] favorites · [x] archive + undo · [x] notes · [x] copy URL · [x] quick open · [x] keyboard shortcuts · [x] export CSV/JSON

**Links** — [x] save links from any website (D-022) · [x] short links resolved server-side with SSRF protection; original kept (D-023) · [x] safe tracking-parameter removal · [x] redirect wrappers unwrapped · [x] search by site

**Extension** — [x] right-click "Save to Postshelf" anywhere: link → image → video → selected URL → LinkedIn post under the cursor → page; side panel with the URL filled in → Continue → organise → save (D-021, D-024) · [x] detect current post URL (activeTab) · [x] save to account · [x] collection + tag selection · [x] create a collection from the popup (D-036) · [x] pick a post on screen on LinkedIn feed/profile/company pages, no buttons injected (D-037) · [x] link previews for articles, papers, GitHub, YouTube and websites in the popup, cards and detail page, with the page's own image and clean source icons; older items filled in the background (D-037) · [x] success/duplicate/error states · [x] secure connect (hashed, revocable token; origin-bound) · [x] context menu · [x] keyboard shortcut

**UX** — [x] light/dark/system · [x] responsive + mobile drawer · [x] skeletons · [x] empty states · [x] toasts · [x] accessible dialogs/forms · [x] error boundaries · [x] 404

**Engineering** — [x] zod validation · [x] server-side authorization · [x] rate limiting · [x] structured logging · [x] migrations · [x] unit/integration/E2E tests · [x] CI on GitHub Actions (green) · [x] security headers · [x] CSP · [ ] error monitoring

## Prioritised task list (next)

1. Deploy to Vercel + Supabase (after your go-ahead), then point the extension at the production origin (`extension/README.md` → "Before publishing").
2. Bulk actions (multi-select move/tag/archive/delete).
3. "All of these tags" filter mode; collection drag-to-reorder.
4. Accessibility checks (axe) in E2E; Firefox/WebKit runs.
5. Error monitoring (e.g. Sentry) once deployed. It needs an account, so it waits for your OK.

## Known issues / limitations

- The multi-tag filter uses "any of" semantics (documented in the UI).
- Title suggestions for `/pulse/` articles can include the author's name (slug heuristic).
- Custom ordering is per page (move up/down within the visible page).
- The privacy page is final, with a contact email for privacy requests (11 Dec 2026).
- The extension's toolbar-click path (activeTab reading the tab URL) is checked by hand only. E2E opens the popup with `?url=`, the same path the context menu uses.
- Local machine only:
  - Playwright's bundled Chromium won't start on this Windows Insider build, so the extension E2E runs here with `E2E_EXTENSION_CHANNEL=msedge`. CI on Linux uses the bundled Chromium.
  - Docker Desktop sometimes needs its stale sockets cleared before it will start (see DEVELOPMENT_LOG).

## Decisions / credentials needed from you

1. **Product name & domain**: "LinkedIn" can't be in a product name (trademark). The working name is "Postshelf"; change it in `web/src/lib/site.ts` and `extension/manifest.json`. (D-010)
2. ~~GitHub repository~~ ✅ Done: pushed to HarshitaShibe/postshelf. Note that the repo is **public**; nothing secret is in it. If you'd rather keep it private, switch it in GitHub → Settings → Danger Zone. CI still runs on private repos (free minutes apply).
3. **Google OAuth**: a Google Cloud OAuth client (ID + secret), so I can test Google sign-in.
4. **Deployment go-ahead**: Supabase + Vercel projects (free tiers are fine). I won't create accounts or deploy without your explicit approval.
5. **Email sending**: an SMTP provider for production auth emails (the free tiers of Resend or Postmark are fine).
6. **Chrome Web Store** (later): publishing needs a developer account (one-time $5 fee). That is your call.

### Session 2, later: shareable collections (D-025)
- **Share** button on every collection: "Anyone with the link" (on/off, copy, create a new link) and invite by email (viewer access). Members and pending invites are listed, with remove and cancel.
- Public read-only page `/s/<token>`, works signed out; `noindex`, no Referer.
- **Shared with you** in the sidebar: accept or decline invitations, open shared collections, leave.
- Notes and archived posts are never shared. RLS on your own tables is unchanged; shared reads go through access-checked database functions (migration `20261208000001`).
- Not yet: invitation emails (needs SMTP), editor role and Workspaces (next on your roadmap, needs your go-ahead).
- Also fixed: a hydration warning caused by browser extensions (Grammarly) adding attributes to `<body>`.
- Tests: 80 unit, 45 integration, 12 E2E.

### Session 2, later: workspaces (D-026)
- A **library switcher** at the top of the sidebar: Personal library, your workspaces, or "+ New workspace…" (Research, Project or Team).
- Each workspace has its own collections, posts, tags, dashboard and search. Your personal library is unchanged and stays private.
- **Members & settings:** see members; change roles (owner/admin); invite by email with a role; cancel invitations; remove members; leave; edit the name and type; delete the workspace (type its name to confirm).
- **Roles:** owner, admin, editor, viewer, enforced in the database. Viewers see "View only" and no editing controls.
- Workspace invitations appear under **Shared with you**, with Join and Decline.
- Notes on workspace posts are visible to all members, and the form says so.
- Not yet: moving posts from personal into a workspace, the extension saving into a workspace, ownership transfer, invitation emails, private notes in workspaces, activity feed.
- Tests: 83 unit, 58 integration, 13 E2E.

### Session 2, later: Smart Inbox (D-027)
- **Inbox** in the sidebar, with a count. Posts saved without a collection land there, from the web app or the extension, in every library.
- Each post shows suggested collections and tags with the reason ("2 posts by Jane Doe are here", "Mentions “pricing”"). The best collection is preselected, and tags are one click each.
- **File** (or **Done** if nothing is chosen), with Undo, plus **Mark all as done**.
- Rule-based: nothing leaves your library, and no AI is used.
- Tests: 90 unit, 63 integration, 14 E2E.

### Session 2, later: Advanced Search (D-028)
- Search box operators: `author:`, `tag:`/`#`, `site:`, `in:`, `title:`, `notes:`, `is:`, `has:`, `after:`/`before:`, `"phrases"` and `-exclude`. Bad values show a warning instead of failing.
- Ranked results ("Best match"), with stemming ("experiment" finds "experiments") and partial-word matching.
- A removable chip for each part of the query, an **Advanced** form that builds the query, and **Search tips**.
- Matches are highlighted in titles and descriptions, with an "In your notes: …" excerpt.
- Works in every library (personal and workspaces) and inside a collection.
- Tests: 98 unit, 70 integration, 15 E2E.
- ⚠️ **Your C: drive is almost full** (about 80 MB free during testing, 177 MB after I removed regenerable build output). Docker, the database and builds can fail when it's full. The largest items I saw that aren't mine to delete: `%TEMP%\DockerDesktopUpdates` (≈576 MB) and `%TEMP%\vscode-stable-user-x64` (≈270 MB). Docker Desktop's disk image is probably much larger; "Clean / Purge data" in Docker Desktop, or `docker system prune`, can free space.

### Session 2, later: UX audit and the five biggest fixes (D-029)
- `UX_AUDIT.md` covers how the audit was done, what already works, the five biggest problems, smaller findings and the status of each fix.
- **Fixed:**
  1. A dropped connection no longer replaces the page with an error screen. You get a toast, the change rolls back, and an offline banner appears.
  2. Notes autosave on the post page with a visible status; a collection menu on the post page; "Last edited" is now accurate.
  3. Bulk select and actions (move, tag, favorite, archive, delete) with undo, or confirmation for delete.
  4. The Overview shows the inbox prompt and Continue reading. Every dialog focuses the right field. Quick Save is paste + Enter, with optional fields behind "More details".
  5. Collections show Private or Shared status; there's a new Recently updated sort.
- **Local demo library for testing:** `node web/scripts/seed-demo.mjs`. It runs only against a local Supabase; the sign-in details are in the script.
- **Proposed, not started (need your OK):** the sidebar on tablet widths.

### Pinned collections (D-030)
- Pin a collection from its card or its page. Pins are personal (also in team workspaces, where viewers can pin too).
- Pinned collections come first in the sidebar and on the Collections page, and have their own row on the Overview.

### Personal notes + collaboration (D-031)
- On a workspace post: **Team notes** (shared, now labelled), **My private notes** (only you, autosaved) and a **Discussion** (comments).
- Viewers read the discussion but can't comment; editors and above comment; you edit and delete your own; admins and owners can delete any comment.
- Leaving a workspace deletes your private notes there; your comments stay.
- Not yet (needs your go-ahead): search over private notes and comments, comment counts on cards, live updates and @mentions (roadmap item 6).
- Tests: 102 unit, 89 integration, 17 E2E.

### Clean-up and error scan (D-032)
- Fixed: after an account is deleted elsewhere, an open browser is signed out with an explanation, instead of showing errors like "Could not create a token."
- Docs moved to `docs/`; the README describes the repository layout.
- Scan: no console errors, no unused files, 0 dependency vulnerabilities.
