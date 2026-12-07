# Architecture

Postshelf (working name for "LinkedIn Post Organizer") is a multi-tenant SaaS web app for saving LinkedIn post **links** with user-written metadata. It never stores, fetches or scrapes LinkedIn content.

## System overview

```
Browser ──HTTPS──▶ Next.js 16 on Vercel ─────────────▶ Supabase
  (React 19 UI)     ├─ proxy.ts  (session refresh,       ├─ Auth (email+password, Google OAuth)
                    │             route gating)          ├─ PostgREST  ◀── every query carries the
                    ├─ Server Components (reads)         │               user's JWT → RLS applies
                    ├─ Server Actions (writes, zod)      └─ Postgres 17 (RLS, constraints, RPCs)
                    └─ Route handlers (/auth/*)
```

- **No service-role key at runtime.** The app only uses the publishable (anon) key plus the signed-in user's session cookie. Every read and write is executed *as the user*, so Postgres Row Level Security is the authorization boundary — not application code.
- **Defence in depth:** zod validation in Server Actions → Postgres `CHECK` constraints → RLS policies → composite foreign keys that make cross-user references impossible.

## Repository layout

```
linkedin/
├─ supabase/
│  ├─ config.jsonc              # local stack config (auth redirect URLs, Google provider)
│  └─ migrations/               # version-controlled schema (applied in order)
├─ web/                         # Next.js app
│  ├─ src/proxy.ts              # Next 16 "proxy" (formerly middleware): session refresh + redirects
│  ├─ src/app/
│  │  ├─ page.tsx               # public landing page
│  │  ├─ (auth)/…               # login, signup, forgot-password, reset-password
│  │  ├─ auth/callback|confirm  # OAuth / email-link handlers (PKCE code + token_hash)
│  │  └─ (app)/…                # authenticated app: dashboard, posts, collections, tags, settings
│  ├─ src/server/
│  │  ├─ auth.ts                # getSessionUser() (JWT verified via getClaims), requireUser()
│  │  ├─ queries.ts             # all reads (RLS-scoped)
│  │  ├─ rate-limit.ts          # Postgres-backed rate limiter
│  │  └─ actions/*.ts           # all writes ("use server"), validated, rate-limited
│  ├─ src/lib/
│  │  ├─ linkedin-url.ts        # URL parsing, normalisation, canonical key (duplicate detection)
│  │  ├─ validation.ts          # zod schemas shared by client and server
│  │  ├─ supabase/{client,server,proxy}.ts
│  │  └─ types/database.ts      # generated from the local DB (npm run db:types)
│  ├─ src/components/{ui,app,auth}
│  └─ tests/{integration,e2e}
└─ .github/workflows/ci.yml
```

## Data model

| Table | Purpose | Key constraints |
|---|---|---|
| `profiles` | 1:1 with `auth.users` (name, avatar) | created by `on_auth_user_created` trigger |
| `collections` | user folders | unique `(user_id, lower(trim(name)))`, color enum, `last_accessed_at` |
| `saved_posts` | a saved link + user metadata | `url` must start `https://(www.)linkedin.com/`; unique `(user_id, canonical_key)`; generated `search_text`; trigram index |
| `tags` | user labels | unique `(user_id, lower(trim(name)))` |
| `post_tags` | M:N posts↔tags | PK `(post_id, tag_id)` |
| `rate_limits` | fixed-window counters | no direct access; only via `consume_rate_limit()` |

**Relationship model:** a post belongs to **zero or one** collection (`saved_posts.collection_id`), and to **many** tags. One-collection-per-post keeps "move to collection" unambiguous; tags provide the many-to-many dimension. See DECISIONS D-003.

**Cross-tenant safety via composite FKs.** Every child row carries `user_id`, and references use `(id, user_id)`:
`saved_posts(collection_id, user_id) → collections(id, user_id)` and `post_tags(post_id|tag_id, user_id) → saved_posts|tags(id, user_id)`. A user physically cannot attach their post to someone else's collection or tag, even through a bug. Deleting a collection uses `ON DELETE SET NULL (collection_id)` (PG15+) so posts survive and keep their owner.

**RLS:** every table has RLS enabled with owner-only policies using `(select auth.uid())` (evaluated once per statement). `anon` has all grants revoked.

**RPCs** (all `security invoker` except the rate limiter):
- `set_post_tags(post_id, tag_ids[])` — atomic replace of a post's tags.
- `dashboard_stats()` — counters in one round trip.
- `consume_rate_limit(action, limit, window)` — `security definer`, bucket key is always prefixed with `auth.uid()`.

## Duplicate detection

`parseLinkedInUrl()` turns any accepted LinkedIn URL into `{ url, canonicalKey }`:
- Posts: the activity/ugcPost/share URN is extracted from either `/feed/update/urn:li:activity:…` or the `/posts/…-activity-<id>-…` slug → `canonicalKey = "urn:li:activity:<id>"`. Share links, feed links, tracking params, `m.`/country subdomains all collapse to the same key.
- Articles/newsletters/events: normalised URL (https, `www`, no query/fragment, trailing slash).
- The form checks duplicates live (debounced server action); the DB unique index is the final guarantee (race-safe).

## Request flow (save a post)

1. Client form validates the URL locally (same parser) and shows the duplicate status live.
2. `createPost` server action: verify session (`getClaims`) → zod → parse URL → rate-limit RPC → duplicate lookup → insert (RLS `with check`) → `set_post_tags` → `revalidatePath`.
3. Errors map to typed results (`validation`, `duplicate`, `rate_limited`, `unauthorized`, `server`) rendered as field errors / toasts. Unexpected DB errors are logged as structured JSON (no URLs, notes or tokens in logs).

## Auth

- Email + password, Google OAuth (Supabase provider), password reset via email link.
- `@supabase/ssr` cookie sessions. `proxy.ts` refreshes the session on every request and redirects signed-out users away from app routes (UX only — authorization is enforced by RLS).
- `/auth/callback` exchanges PKCE codes (OAuth, confirmation, recovery); `/auth/confirm` supports token-hash email templates. All `next=` redirects pass through `safeNextPath()` (no open redirects).
- Auth errors never reveal whether an email exists.

## Rendering

All app routes are dynamic and per-user. Next 16's Cache Components is **off** (D-007). Reads happen in Server Components; mutations are Server Actions followed by `revalidatePath("/", "layout")` so the sidebar counts, dashboard and lists stay consistent.

## Security headers

`next.config.ts` sets HSTS, `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy and a restrictive Permissions-Policy.

**CSP (D-016):**
- `proxy.ts` generates a nonce per request and sends `script-src 'self' 'nonce-…' 'strict-dynamic'`.
- `connect-src` allows only self and the Supabase origin; `frame-ancestors`, `object-src` and `frame-src` are `'none'`.
- The root layout reads the nonce from the `x-nonce` request header and gives it to next-themes' inline script.

## Data export and account deletion

- `GET /api/export?format=csv|json` (session only, rate-limited 10 per 10 min) streams the user's posts, collections and tags, read in batches of 1000 under RLS.
- `delete_my_account()` (SECURITY DEFINER, `auth.uid()` only) deletes the auth user. Every user-owned table cascades from `auth.users`.

## Chrome extension (implemented: `extension/`, D-017/D-018)

```
popup / context menu ──Bearer psk_…──▶ /api/v1/* (Next.js route, publishable key, no session)
                                          │ rpc
                                          ▼
                     api_library / api_find_post / api_save_post  (SECURITY DEFINER)
                                          │ _api_user(token): sha256 → api_tokens → user_id
                                          ▼
                       rows WHERE user_id = token owner (composite FKs + CHECKs still apply)
```

- **Manifest V3:**
  - Permissions are `activeTab` (the tab URL only, on click or shortcut), `storage` and `contextMenus`.
  - Host permission only for the web app's origin, plus one read-only content script on linkedin.com that identifies the right-clicked post (D-024). No cookies.
- **Entry points:**
  - Toolbar popup (active tab URL) and Alt+Shift+S.
  - Right-click menu "Save to Postshelf" on any http(s) page (`contexts: ["all"]`). `capture.js` picks the URL in this order: link, image (`srcUrl`), video/audio file or its embedded player's page (`frameUrl`), a selected URL, then the page. On LinkedIn, when that is only the page (or a profile link inside a post), the background asks `linkedin-post.js` in that tab and frame which post was right-clicked (1.5 s limit), and the panel shows "Finding the post…" until the answer arrives. It opens the **side panel** (`chrome.sidePanel.open`, called synchronously inside the click handler) at `popup.html?panel=1`.
  - Handover: the clicked URL goes through `chrome.storage.session`; the panel takes it once on load, or on change if it's already open.
  - Panel flow: URL step (editable) → Continue → the same lookup, duplicate and save views as the popup.
  - If the side panel can't open, the extension falls back to a popup window. (D-021)
- **Connect:**
  - `/extension/connect?ext=<id>` (signed in, allow-listed ID) calls `create_api_token`, then `chrome.runtime.sendMessage(id, {token, apiBase})`.
  - The extension's background worker checks that the sender origin is in its allowlist and equals `apiBase`, then stores both in `chrome.storage.local`.
- **API:**
  - `GET /api/v1/me` returns the user, collections and tags for the popup.
  - `GET /api/v1/posts/lookup?url=` validates with the shared `parseLinkedInUrl` and returns the suggested title and an existing duplicate.
  - `POST /api/v1/posts` saves (201), or returns the existing post (200, `duplicate: true`).
  - `POST /api/v1/collections` creates a personal collection (201), or returns the one with that name (200, `existing: true`).
  - `GET /api/v1/posts/preview?url=` returns the link's public preview, its type label and facts line (D-037); LinkedIn links get none.
- **Link previews** (D-037): `server/safe-fetch.ts` (SSRF-guarded GET), `server/link-metadata.ts` (per-type fetchers plus a short cache), `lib/link-preview.ts` (parsing, validation, display). Stored in `saved_posts.preview` after the response, with the saver's own access.
  - Errors map to 400/401/429.
- **Tokens:** hashed with SHA-256, shown once, and listed/revoked in Settings → Browser extension. A revoked token gets a 401 response, and the popup then shows Connect again.

## Saving links (any website) and short-link resolution (D-022, D-023)

```
input URL ─▶ parseSaveUrl (lib/save-url.ts, pure, runs in browser and server)
               ├─ http/https only, no credentials, no local/private hosts
               ├─ redirect wrappers unwrapped offline (linkedin.com/redir, google.com/url, l.facebook.com)
               ├─ LinkedIn → parseLinkedInUrl (URN key; non-post LinkedIn pages refused)
               ├─ other sites → known tracking params removed; key = host(no www)+path+sorted query
               └─ short-link host? ─▶ resolveShortLink (server/url-resolver.ts)
                                        each hop: DNS → every address must be public → connect to that
                                        address only → GET, read status + Location, discard the body
                                        stop when leaving shorteners (destination not requested; never LinkedIn)
                                        ≤5 redirects, 4 s per hop, 8 s total, loop detection
            ─▶ intakeLink (server/link-intake.ts): final URL, original short link, resolution status,
               title suggestion; resolution failure → save the short link with a warning
```

- Used by: `/api/v1/posts/lookup` and `/api/v1/posts` (extension), and `checkPostUrl` / `createPost` / `updatePost` (web form).
- Rate limit: 30 resolutions per minute per user. `consume_rate_limit` covers web sessions; `api_consume_rate_limit` covers API tokens.
- `saved_posts.url` accepts any http(s) URL (DB check). `original_url` keeps the short link. `search_text` includes the URL, so you can search by site.

## Sharing collections (D-025)
- Tables: `collection_share_links` (one secret token per collection), `collection_invites` (email, lowercased), `collection_members` (viewer). All three have a composite FK `(collection_id, owner) → collections(id, user_id) ON DELETE CASCADE`.
- RLS: owners read their links, invites and members; a member reads their own membership. Owners delete invites and members; members delete themselves. No insert/update grants.
- Writes: `set_collection_share_link(id, enable|reset|disable)`, `invite_to_collection(id, email)`, `respond_collection_invite(id, accept)`. All are owner- or invitee-checked SECURITY DEFINER functions, with rate limits.
- Reads: `get_public_collection(token)` (anon allowed), `get_shared_collection(id)` (member or owner), `list_shared_with_me()`, `my_collection_invites()` (matched on the caller's confirmed email). They all use `_shared_collection_payload`, which returns only shared fields (no notes, no archived posts).
- App: `web/src/server/sharing.ts` (queries), `web/src/server/actions/sharing.ts`, `components/app/share-dialog.tsx`, `components/shared-collection-view.tsx`, routes `/s/[token]` (public), `/shared`, `/shared/[id]`.

## Workspaces (D-026)
- Tables: `workspaces` (owner_id, name, kind), `workspace_members` (role owner/admin/editor/viewer; one owner), `workspace_invites` (email, role).
- Content tables (`collections`, `saved_posts`, `tags`, `post_tags`) have `workspace_id` (null = personal library) and `created_by`. Uniqueness is per library (`NULLS NOT DISTINCT`).
- Trigger `_space_guard`: on workspace rows it sets `user_id` to the workspace owner and `created_by` to the caller; it forbids changing `workspace_id`/`user_id`, and references to collections or tags in another library.
- RLS: `*_personal_all` (owner, `workspace_id IS NULL`); `*_workspace_read` (any member); `*_workspace_insert|update|delete` (editor and up), via `_my_workspaces(min_role)`.
- Functions: `create_workspace`, `invite_to_workspace`, `my_workspace_invites`, `respond_workspace_invite`, `set_workspace_member_role`, `remove_workspace_member`, `workspace_role`, and `dashboard_stats(p_workspace_id)`.
- App: `web/src/server/workspace.ts` (`getCurrentSpace`, `inSpace`), `server/actions/workspaces.ts`, `components/app/workspace-switcher.tsx`, `workspace-settings.tsx`, route `/workspace`. The cookie `ps_workspace` (httpOnly) holds the selection.

## Smart Inbox (D-027)
- `saved_posts.in_inbox`, maintained by trigger `_inbox_state`: true on insert without a collection; false when filed into a collection or archived. The app sets it to false (done) or true (undo). Partial index `saved_posts_inbox_idx`.
- `web/src/server/queries.ts`: `inboxCount()` (sidebar) and `getInbox()` (oldest 50, plus suggestions from the library's 1,000 most recent organised posts). `web/src/lib/inbox-suggest.ts` holds the pure scoring. `web/src/server/actions/inbox.ts` holds `fileInboxPost`, `restoreInboxPost` and `markInboxDone`. The UI is `/inbox` (`components/app/inbox-list.tsx`).

## Advanced search (D-028)
- `saved_posts.search_tsv`: a generated, weighted tsvector with a GIN index. `search_text` (trigram) remains for substrings.
- `search_posts(p_workspace_id, p_words, p_phrases, p_exclude, p_title, p_notes, p_authors, p_sites, p_tag_names, p_tag_ids, p_collection_ids, p_collection_names, p_unsorted, p_favorite, p_inbox, p_archived, p_has, p_after, p_before, p_sort, p_limit, p_offset)` returns `(id, rank, total)`. It is SECURITY INVOKER, with a limit of at most 100.
- `web/src/lib/search-query.ts` holds the parser, formatter and highlighting. `web/src/server/queries.ts` `searchPosts()` maps the query and URL filters to the function. `components/app/search-ui.tsx` has the chips, Advanced form, tips and `Highlighted`.

## Client → server action calls (D-029)
- Client components import actions from `web/src/lib/actions/<module>.ts`. These are thin `safeAction(...)` wrappers over `web/src/server/actions/<module>.ts`.
  - A request that fails in transit returns `{ ok: false, error }` instead of throwing into the route's error boundary.
  - Auth form actions used with `useActionState` import the server module directly.
- Bulk actions: `server/actions/bulk.ts` has `bulkUpdatePosts(ids, op)` and `undoBulkUpdate(snapshot)`, scoped to the current library with `inSpace`, with RLS deciding permissions. The UI is `components/app/bulk-bar.tsx`, plus select mode in `PostGrid`.
- Notes autosave: `components/app/notes-editor.tsx` → `setNotes(id, notes)`.
- `saved_posts.updated_at` is maintained by `_saved_posts_updated_at()`, which ignores bookkeeping columns. `search_posts` accepts `p_sort = 'updated'`.
- Collection sharing status: `listCollections` and `getCollection` embed share-link existence and member/invite counts (never the token) as `sharing`.

## Pinned collections (D-030)
- `collection_pins` is per user. `listCollections` and `getCollection` embed `collection_pins(pinned_at)`; RLS returns only your row. `pinnedFirst()` orders pinned collections first.
- The Overview loads pins with `collection_pins!inner`.
- Pin and unpin go through `setCollectionPinned(id, pinned)` (server action) and `PinButton` (UI).

## Private notes and discussion (D-031)
- Tables: `post_private_notes` (PK `user_id, post_id`; own rows only) and `post_comments` (members read; editors insert; author updates `body`; author or admin deletes). Both revoke Supabase's default privileges and grant exactly what the policies use.
- `_comment_guard()` (before insert/update) sets `workspace_id` from the post and `author_id := auth.uid()`, refuses personal posts (23514) and freezes everything but `body` on update, setting `edited_at`.
- `_member_left()` (security definer, after delete on `workspace_members`) removes the departing member's private notes in that workspace.
- Server: `server/discussion.ts` `getDiscussion(post)` loads comments, member emails and your private note through RLS; `server/actions/discussion.ts` has `setPrivateNotes`, `addComment`, `editComment` and `deleteComment` (rate limit `comment.write`, 30/min). The client calls them through `lib/actions/discussion.ts`.
- UI: the post page shows Team notes, My private notes (a second `NotesEditor` with a custom `save`) and `components/app/discussion.tsx`.

## Deleted accounts with a live token (D-032)
- `(app)/layout.tsx`: if `getProfile` finds no row, redirect to `/auth/session-ended`.
- `app/auth/session-ended/route.ts`: confirms with `auth.getUser()`, then `signOut({ scope: "local" })` and redirects to `/login?ended=1`.

## Source of a saved link (D-033)
- `saved_posts.source` is `generated always as (public.link_source(url)) stored`. It's one of `linkedin`, `youtube`, `github`, `paper` or `article`, worked out from the host (subdomains included). It can't be written directly.
- `web/src/lib/source.ts` has the same rules for the UI (source badges and filter labels). `tests/integration/source.test.ts` checks the TS and SQL classifications agree for every listed host.
- The Library filter is the URL parameter `source=`. The plain list uses `.eq("source", …)` (indexed per owner and per workspace), and search passes `p_sources` to `search_posts`.
- Grid or list view is the `postshelf-view` cookie (`lib/library-view.ts`), read by the server pages so the first render matches.

## My Notes (D-034)
- `/notes` calls `getNotes({ q, kind })`. It reads `saved_posts.notes` in the current library and, in a workspace, `post_private_notes` joined to posts in that workspace (`saved_posts!inner`). Both run under the user's RLS.
- It loads at most 200 of each kind, merges them by time, and filters with `ilike` on escaped text.
