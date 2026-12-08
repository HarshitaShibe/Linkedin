# Technical decisions

Format: context → decision → consequences. Newest at the bottom. Items marked **NEEDS YOUR INPUT** are open.

### D-001 — Monorepo: `supabase/` + `web/` (+ `extension/` later)
Database migrations, web app and the future extension version together. `web/` is the Vercel root directory.

### D-002 — Store links and user metadata only
Per product rules: no scraping, no automatic content fetch, no LinkedIn cookies or private APIs. Title suggestions are derived **only from the URL slug** (pure string parsing). Author handle likewise from the URL. Enforced in the DB too: `url` must match `^https://(www\.)?linkedin\.com/`.

### D-003 — One collection per post, many tags per post
`saved_posts.collection_id` (nullable) instead of a `collection_posts` join table. Makes "move to collection", per-collection counts and collection-scoped search simple and unambiguous; tags already provide many-to-many organisation. Can migrate to a join table later without breaking the UI model if multi-collection membership becomes a requirement.

### D-004 — Composite foreign keys for tenant isolation
`(id, user_id)` unique keys + composite FKs make cross-user references impossible at the schema level, complementing RLS. Requires PG15+ for `ON DELETE SET NULL (collection_id)`.

### D-005 — Canonical key for duplicate detection
Posts keyed by URN (`urn:li:activity:<id>`) extracted from either URL form; other content types by normalised URL. Unique index `(user_id, canonical_key)` is the source of truth; the form does a live, debounced pre-check for UX. `lnkd.in` short links are rejected (resolving them would require fetching).

### D-006 — No service-role key in the app
All runtime access uses the publishable key + user session, so RLS always applies. The secret key is only used by local integration tests to create/delete test users.

### D-007 — Next.js 16 Cache Components disabled
The scaffold enables `cacheComponents`. Every page here is per-user and dynamic, so the extra Suspense/`use cache: private` choreography adds risk without benefit for an MVP. Revisit for the public landing page if performance requires.

### D-008 — Server Actions for mutations, typed results
Writes go through `"use server"` actions returning `ActionResult` (`ok` / typed error code + field errors), never throwing to the client. A versioned REST API (`/api/v1`) exists for the Chrome extension only (D-017).

### D-009 — Postgres-backed rate limiting
`consume_rate_limit()` (fixed window, per user+action) works across serverless instances with no extra infrastructure (no Redis/Upstash cost). Fails open on infra errors because RLS — not the limiter — is the security boundary. Supabase Auth applies its own rate limits to sign-in/sign-up/reset.

### D-010 — Product name "Postshelf" (working name) — **NEEDS YOUR INPUT**
LinkedIn's trademark guidelines don't allow third-party products to use "LinkedIn" in their name or branding. The UI uses the working name **Postshelf** (single constant in `web/src/lib/site.ts`) and describes itself as "for LinkedIn posts" with a "not affiliated with LinkedIn" footer. Pick a final name/domain before launch.

### D-011 — Search: trigram `ILIKE` over a generated column
`search_text = lower(title || description || notes || author)` with a `pg_trgm` GIN index. Substring matching suits short user-written text better than full-text stemming. User input is LIKE-escaped. Upgrade path: `websearch_to_tsquery` + ranking if libraries get large.

### D-012 — Tag filter semantics: "any of"
Selecting multiple tags shows posts having **any** of them (PostgREST inner-join filter); the UI says so. "All of" requires an RPC — deferred until users ask.

### D-013 — Custom ordering via fractional positions
`position double precision`; moving a post sets it between its neighbours (no bulk renumbering). New posts get `-epoch` so they appear first in custom order.

### D-014 — Native `<dialog>` for modals
Gives focus trapping, Esc handling and inert background without a UI library; keeps the bundle small and the look custom.

### D-015 — Testing pyramid
Unit (Vitest + Testing Library) for parsing/validation/components; **integration tests against a real local Supabase** for RLS (two real users through PostgREST); Playwright E2E for critical journeys including cross-user isolation through the UI.

### D-016 — CSP with per-request nonces
`proxy.ts` generates a 128-bit nonce per request and sets the CSP on both the request (so Next.js tags its own scripts) and the response. `script-src 'self' 'nonce-…' 'strict-dynamic'` (plus `'unsafe-eval'` in dev only). Styles use `'unsafe-inline'`: style injection is far lower risk and Tailwind/next-themes need it. Every page is dynamic anyway (D-007), so nonces cost nothing in caching.

### D-017 — Extension auth: personal API tokens + SECURITY DEFINER functions
The extension can't share the site's cookies safely, so it uses a revocable bearer token (`psk_` + 192 random bits). Only the SHA-256 hash is stored. `/api/v1` routes call Postgres functions with the publishable key; each function resolves the token to one user id and touches only that user's rows, so composite FKs and CHECK constraints still apply and no service-role key is needed (keeps D-006). Tokens are rate-limited and capped at 10 per user.

### D-018 — Extension connect handshake
Instead of copy-pasting tokens, `/extension/connect?ext=<id>` (signed-in) creates a token and sends it with `chrome.runtime.sendMessage` to an **allow-listed** extension ID (`NEXT_PUBLIC_EXTENSION_IDS`). The extension accepts it only from origins in its own allowlist and stores the issuing origin as the API base, so a token never goes anywhere else. The dev build has a fixed ID via the manifest `key`. Permissions are minimal: `activeTab`, `storage`, `contextMenus`; no content scripts and no access to linkedin.com (D-002).

### D-019 — Extension E2E browser channel
On this dev machine (Windows Insider build) Playwright's bundled Chromium won't launch, so the extension spec takes `E2E_EXTENSION_CHANNEL` (`msedge` locally). CI on Linux uses the default bundled Chromium. Edge is Chromium, so MV3 behaviour is the same.

### D-020 — Export format
CSV for spreadsheets (UTF-8 BOM, CRLF, RFC 4180 quoting, cells starting with `= + - @` prefixed with `'` to block formula injection) and JSON for a complete, re-importable copy. Session-only (not exposed to API tokens) and rate-limited.

### D-021 — Right-click menu + side panel, no in-page buttons
You asked for a Save button inside each LinkedIn post, then chose a right-click menu instead. LinkedIn's policy bans extensions that "modify the appearance of" its pages (https://www.linkedin.com/help/linkedin/answer/a1341387), and LinkedIn detects such extensions. So Postshelf injects nothing and has no content scripts:
- "Save to Postshelf" appears only on post/article links (`targetUrlPatterns`) and uses exactly the link that was right-clicked, so two posts on screen can't be mixed up.
- It opens Chrome's side panel (`sidePanel` permission, Chrome 114+; the manifest already requires 116), handing the URL over through `chrome.storage.session`.
- Toolbar popup behaviour is unchanged.

### D-022: Save links from any website (amends D-002)
You asked for right-click saving from any website, "not just LinkedIn". Postshelf now saves any http(s) link:
- LinkedIn posts keep their special handling (URN duplicate key, title from the slug). LinkedIn pages that aren't posts are still refused.
- The DB check changed from "linkedin.com only" to "http(s), no whitespace, no credentials".
- The rest of D-002 stands: only links and the user's own metadata are stored, and page content is never fetched. Titles come from the URL path, not the page.
- Tracking parameters are removed only from a known list (utm_*, fbclid, gclid…, plus per-site share trackers like YouTube `si`), so links keep working.
- The right-click menu (D-021) now appears on every http(s) page, for links, selected text and the page itself.

### D-023: Server-side short-link resolution with SSRF protection
Short links (bit.ly, lnkd.in, t.co, …; list in `SHORTENER_HOSTS`) are followed on the server so the real destination is shown, saved and used for duplicate detection. The short link is kept in `original_url`.
- **Security:**
  - http/https only and ports 80/443 only.
  - Every hop's DNS answers must all be public: loopback, RFC 1918, link-local and cloud metadata, CGNAT, multicast, reserved, NAT64/6to4 and ULA are all refused.
  - The connection is pinned to the checked IP.
  - At most 5 redirects, 4 s per hop, 8 s in total, with loop detection.
  - The body is never read, and no cookies are sent.
- **Only shortener hosts are requested.** The destination itself is not requested, so LinkedIn is never contacted, paywalls and logins aren't touched, and a site isn't hit just because a link was saved.
  - Downside: a dead *destination* isn't detected, only a dead short link.
- **If resolution fails** (timeout, 404, blocked, loop, interstitial page), the short link can still be saved, and the reason is shown.
- Rate limit: 30 resolutions per minute per user.

### D-024: Universal right-click, plus a read-only LinkedIn content script (amends D-002, D-018, D-021)
You asked that "Save to Postshelf" appear on every right-click and that a right-click anywhere inside a LinkedIn post save that post.
- The menu uses `contexts: ["all"]`. The URL priority is link → image → video/audio (file, or embedded player page) → selected URL → LinkedIn post → page, using only `linkUrl`, `srcUrl`, `mediaType`, `frameUrl`, `selectionText` and `pageUrl`. Non-web URLs (blob:, data:) are skipped, with a note.
- **Why a content script:** Chrome's menu data can't tell which LinkedIn post was right-clicked (`pageUrl` is just the feed). So `linkedin-post.js` runs on linkedin.com only. It records the right-click target, and only when you choose Save does it read that post's public ID: an ID attribute on an ancestor, or the permalink of the enclosing `<article>`/`role="article"` card.
- **Never guesses:** it stops at feed-level containers and at elements containing another post's card, and returns nothing if a card links to two posts (e.g. a shared post).
- **It reads no text and changes nothing**, so it neither scrapes nor modifies LinkedIn's pages (see LinkedIn's extension policy in D-021).
- **Cost:** the install prompt now says the extension can read and change data on linkedin.com.
- **If LinkedIn's markup changes,** detection falls back to the page URL, and you can still save by right-clicking the post's timestamp link.

### D-025: Read-only sharing of collections, without widening RLS
You asked for collections to be shareable. Two ways, both read-only:
- **Anyone with the link:** `/s/<token>` works signed out. The token is 192 random bits, made in Postgres. The owner can turn the link off, or create a new one (the old one stops working). The page is `noindex` and sends no Referer.
- **Invite by email:** the invitee signs in with that address (it must be confirmed), opens **Shared with you** and accepts or declines. The owner sees members and pending invites and can remove or cancel them; a member can leave.
- **What's shared:** collection name and description, the owner's display name, and non-archived posts (link, title, description, author, date, tag names). **Never** notes, archived posts, emails or user IDs.
- **How it's enforced:** the RLS on `collections` and `saved_posts` is unchanged, so other people still can't read them directly. Shared reads go through SECURITY DEFINER functions (`get_public_collection`, `get_shared_collection`, `list_shared_with_me`) that check access first and return only the shared fields. Links, invites and memberships are written only through owner-checked functions (`set_collection_share_link`, `invite_to_collection`, `respond_collection_invite`). Deletes go through RLS (owner, or the member leaving). Deleting a collection removes all of it (composite FK cascade).
- **Invitations don't reveal accounts:** inviting an address gives the same answer whether or not it has an account. Limits: 50 people per collection, 30 invites and 30 link changes per hour.
- **No email is sent yet:** that needs an SMTP provider (still your decision). The owner tells the person to sign in.
- **Viewer role only, for now.** Editors and the roadmap's Workspaces (Owner/Admin/Editor/Viewer) need posts that don't belong to just one user; that's a bigger schema change, best done together with Workspaces.

### D-026: Workspaces alongside the personal library (roles: owner, admin, editor, viewer)
You approved starting Workspaces from the roadmap.
- **Personal library unchanged:** rows with `workspace_id IS NULL`, under the same owner-only RLS as before (the policies now also require `workspace_id IS NULL`). All 45 earlier integration tests pass unchanged.
- **A workspace** (Research, Project or Team) has its own collections, posts and tags. You switch libraries with the selector at the top of the sidebar. The choice is kept in a cookie, but it is only a preference: membership is checked on every request, and RLS enforces every query.
- **Roles:**
  - **Owner:** everything, including deleting the workspace and making admins.
  - **Admin:** edits content and workspace details; invites, removes and changes editors and viewers.
  - **Editor:** adds, edits and deletes posts, collections and tags.
  - **Viewer:** read only.
  - Enforced in Postgres: RLS by role for content, and SECURITY DEFINER functions for invitations, role changes and removal. The UI only hides what a role can't do.
- **Ownership of workspace rows:** their `user_id` is always the workspace owner, set by a trigger, with `created_by` recording who added them. This keeps the existing composite foreign keys valid with no rewrite. A trigger also blocks moving rows between libraries and references across libraries (a workspace post in a personal collection, a personal tag on a workspace post).
- **Duplicates, collection names and tag names** are unique per library (`NULLS NOT DISTINCT` indexes).
- **Invitations** work like collection invites: matched to a *confirmed* email and accepted under Shared with you. No email is sent yet, because that needs SMTP.
- **Not included:**
  - Data export, the browser extension and token API, and collection share links cover the personal library only. Workspaces are shared by membership.
  - Moving a personal post into a workspace, transferring ownership, private notes inside workspaces (roadmap item 5) and activity history (item 6).
- **Account deletion:** deletes workspaces you own (with their content). Content you added to other people's workspaces stays there, with `created_by` cleared.

### D-027: Smart Inbox, rule-based and explainable (no AI)
Your roadmap describes Smart Inbox as "organising newly saved posts", and puts the AI features off until later phases.
- **What's in the inbox:** a new post that was saved without a collection. It leaves the inbox when you file it into a collection, archive it, or mark it done; Undo puts it back.
  - `in_inbox` is set by a database trigger, so the web app, the extension/API and every workspace behave the same.
  - The migration put existing posts that have no collection, no tags and aren't archived into the inbox. Their `updated_at` was left unchanged.
- **Suggestions** (`web/src/lib/inbox-suggest.ts`) come only from the same library's posts you've already organised (the most recent 1,000):
  - the same author's posts are in that collection or carry that tag;
  - posts from the same website (LinkedIn excluded, since it says nothing about the topic);
  - the title or description mentions the collection's or tag's name.
  - Each suggestion shows its reason ("2 posts by Jane Doe are here"). The top collection is preselected; tags are opt-in.
  - Nothing is sent anywhere. It's deterministic and covered by unit tests.
- **Ordering:** oldest first, 50 at a time, so nothing gets buried. "Mark all as done" clears the posts shown.
- **Viewers** in a workspace can see the inbox but not change it.

### D-028: Advanced Search: operators, ranked full text, explainable results
Your roadmap describes this as "notes, tags, authors and metadata search".
- **Syntax** (`web/src/lib/search-query.ts`, parsed and formatted round-trip):
  - plain words, `"exact phrase"` and `-exclude`;
  - `title:`, `notes:`, `author:`/`by:`, `site:`/`domain:`, `tag:`/`#tag`, `in:"collection"`/`in:unsorted`;
  - `is:favorite|archived|inbox|unsorted`, `has:notes|tags|description|author|shortlink`, `after:`/`before:` (dates).
  - Unknown `x:y` stays as text; bad values become warnings, never errors.
- **Matching** (`search_posts()`, SECURITY INVOKER so RLS applies, one library at a time):
  - Each word must match either the stemmed, weighted full text (`search_tsv`: title A, author and description B, notes C, link D) or a substring (partial words, links).
  - Phrases and exclusions are substring checks. Sites match the domain or its subdomains. Tags from the query must all match; the filter bar's tags are any-of, as before.
- **Ranking:** `ts_rank_cd` plus a bonus for title matches. "Best match" is the default sort whenever there are words; the other sorts still work.
- **UI:**
  - A removable chip for each part of the query.
  - An **Advanced** form that builds the query and shows the matching operator under each field, and a **Search tips** list.
  - Matches are highlighted in titles and descriptions, with an "In your notes: …" excerpt.
  - Highlighting is done client-side with React text nodes, never HTML from the database.
- Searches with no criteria use the existing list query unchanged.

### D-029: Product experience first: audit, then the five biggest UX fixes
Target audience: LinkedIn power users. The journey: Save → Organise → Retrieve → Revisit (see `UX_AUDIT.md`).
- **Network failures are data, not crashes.** Client code calls server actions only through `@/lib/actions/*`, where `safeAction` turns a thrown request failure into `{ ok: false }`. New client code must import from there, not from `@/server/actions/*`. Auth form actions (`useActionState`) are unchanged.
- **Notes autosave** on the post page: one save at a time, retry on failure, never discard typed text. The Edit dialog still edits everything at once.
- **"Last edited" means content changed:** `last_opened_at`, `position` and `in_inbox` are bookkeeping, enforced in the trigger.
- **Bulk actions** operate on the visible page (≤ 100), are scoped to the current library on the server, and return an undo snapshot; delete is confirmed instead.
- **Quick Save stays short:** Link, Title, Collection and Tags. Everything else is behind "More details". Privacy notices are never hidden there.
- **Sharing status is shown, not just enforced.**
- Not done: pinned collections (would need a schema change), tablet sidebar. Both are logged in the audit and need your go-ahead.

### D-030: Pinned collections are personal
- **Storage:** pins live in their own table, `collection_pins (user_id, collection_id, pinned_at)`, not as a flag on the collection.
  - Pinning a team-workspace collection changes only your view.
  - Viewers can pin too, because it's a preference, not an edit.
- **RLS rules:**
  - You see, add and remove only your own pins.
  - You can pin only a collection that's visible to you under your own RLS.
  - At most 50 pins (trigger).
  - Pins disappear when the collection or the account is deleted.
- **Where pins show:**
  - Pinned collections come first (newest pin first) in the sidebar, with a pin marker, and on the Collections page.
  - The Overview has a "Pinned collections" row; Recent collections leaves those out.
  - You pin from the pin icon on a collection card or the Pin button on its page.

### D-031: Personal notes and discussion on workspace posts
- **Three kinds of notes on a workspace post:**
  - **Team notes:** the post's existing `notes`, visible to every member and now labelled that way.
  - **My private notes:** `post_private_notes (user_id, post_id)`, visible only to you, even to the owner. Personal-library posts don't need them; their notes are already private.
  - **Discussion:** `post_comments`, a flat, time-ordered thread.
- **Who can do what (enforced by RLS, column grants and a trigger, not the UI):**
  - Every member reads the discussion.
  - Editors, admins and owners comment. Viewers read only, consistent with "View only" elsewhere.
  - You edit only your own comments ("edited" is shown).
  - You delete your own comments. Admins and owners can delete anyone's (the confirmation says so).
  - The database sets the author and the workspace; after insert only the text can change (`update(body)` grant plus a trigger).
- **Leaving a workspace:** your private notes there are deleted (`_member_left` trigger). Your comments stay with the team's discussion; if the account is deleted they show as "Former member".
- **Writes without upsert:** private notes are saved as update-then-insert, because an upsert would need UPDATE rights on `user_id` and `post_id`, which aren't granted.
- **Not included (later, needs your go-ahead):** search over private notes and comments, comment counts on cards, live updates and @mentions (roadmap item 6, Activity + Notifications), threaded replies.

### D-032: A sign-in token for a deleted account ends the session
- The app checks a sign-in token by its signature only (`getClaims`, no auth-server round trip), so a token stays valid for up to an hour after its account is deleted: by account deletion in another window, an admin, or a local database reset. Writes then failed with foreign-key errors ("Could not create a token.").
- Every account has a `profiles` row (created at sign-up, deleted with the account), so the app layout treats a missing row as "account gone" and sends the browser to `/auth/session-ended`.
- That route asks the auth server (`getUser`). Only if the account or session is really gone does it clear the cookies and show "that account no longer exists" on the sign-in page; if the account exists it returns to the dashboard, and if the auth server can't be reached it shows an error instead of guessing. So a link to it can't sign anyone out of a live account.
- `getProfile` now throws on a database error instead of returning null, so an outage is never mistaken for a deleted account.

### D-033: LinkedIn-first knowledge library: product refinement and source filter
You asked to keep LinkedIn as the starting point while making Postshelf a calm, premium library for everything worth keeping. I refined the existing app rather than rebuilding it.
- **Positioning:** tagline "Never lose an idea worth keeping." The landing page leads with the LinkedIn problem (a great post, buried three months later), then articles, papers, repositories and videos. Navigation reads Overview, Inbox, Library, Favorites, Archive, Tags. Counters say "items", because a library holds more than posts. The Save button stays "Save post": LinkedIn remains the main capture.
- **Honest about what's kept:** Postshelf stores the link and what you write, never a copy of the post. The post page now says so plainly: if the author deletes the post or LinkedIn limits access, the link may stop working, but your title, notes and tags stay. The landing page makes the same promise and no stronger one. Capturing post text would mean scraping, which D-002 rules out.
- **Source (migration `20261215000001`):** `saved_posts.source` is a generated column, from the link's host (`public.link_source`): `linkedin`, `youtube`, `github`, `paper` (a fixed list of research hosts such as arXiv, DOI, IEEE, Springer and ACM) or `article` (everything else). It can't be written directly, and `lib/source.ts` mirrors the same rules for badges. An integration test checks that the two agree for every host. `search_posts` gains `p_sources`, so the source filter also works with search. The "last edited" trigger ignores the column, like the other generated columns.
- **Overview:** the four large stat tiles are replaced by a one-line summary and a quick-save field. Paste a link, or type it and press Save, and the save dialog opens with the link filled in. The Inbox banner became a preview of the newest three items.
- **Library:** source filter chips (All, LinkedIn, Articles & links, Papers, GitHub, YouTube) and a grid/list toggle. The list view is one row per item (actions on hover; tap the row on phones). The view is remembered in a cookie, so the server renders the chosen view with no flash.
- **Not done, needs your go-ahead:** "Projects" (workspaces already cover projects); related items on the post page. ("My Notes" followed in D-034.)

### D-034: My Notes
You asked for a My Notes page.
- **What it shows:** everything you've written about saved items, newest first, with each item's title, source and collection. In your personal library that's each item's notes. In a workspace it's your private notes plus the team notes, each marked as such, with All · Private · Team notes chips. Other people's private notes never appear: they're loaded under the same RLS that limits private notes to their author.
- **Search** matches the note text (case-insensitive and literal: `%` and `_` are escaped). It's separate from the library search, which ranks whole items.
- **No new tables or migrations.** Notes stay edited on the item's page (autosave), and a note opens its item. Editing in two places would split the autosave and conflict logic.
- **Limits:** the 200 most recent notes of each kind are loaded. Past that, the page says so and search reaches older ones. Team notes are sorted by the item's "last edited" time, since team notes have no separate timestamp.

### D-035: Extension popup redesign: preview card, chips, honest preview data
You asked for a premium quick-save popup without rebuilding the extension. The API, auth, token handling, permissions and side-panel hand-over are unchanged.
- **Preview card (about 85–120 px):**
  - **LinkedIn:** the kind of link (post, article, newsletter, event) and the author handle, both from the link the web app already parses, plus the suggested title.
  - **Other sites, from the toolbar:** the tab's title (minus a trailing " | Site") and icon. Chrome gives these to the extension under the existing `activeTab` permission when you click the button.
  - **Right-clicked links** (the tab isn't that page): the suggested title and the site's initial.
- **What it deliberately doesn't show:** no post text and no thumbnails. Getting them would mean reading the page (on LinkedIn, extracting post content) or adding the `scripting` permission. LinkedIn tab titles are never used, because they contain post text. Favicons are loaded only over https (or as data: images), and a broken one falls back to the initial.
- **Composer:**
  - The title is editable and preselected. It's empty with a prompt when there's nothing better than the host.
  - Collections use a styled native select showing the collection's colour or emoji, so it stays fully keyboard and screen-reader accessible.
  - Tags are chips: Enter or comma adds, Backspace removes the last, duplicates are skipped case-insensitively, up to 20, with your tags offered as autocomplete. Enter in the tag field never submits.
  - Notes are collapsed behind "Add a note".
- **No quick "new collection" at first:** the extension API (`/api/v1`) had no endpoint for it, and adding one changes the API contract, so it waited for your go-ahead. Added afterwards in D-036.
- **Save states:** Save to Postshelf → Saving… (spinner, button locked) → Saved to Postshelf (animated check, link to the item). If the server reports the link was already there, the popup says so instead. Errors keep the form, say nothing was saved and allow retry. Ctrl+Enter saves. A revoked or expired token shows "connection has ended" on the Connect screen.
- **Header and footer:** a Library shortcut sits in the header. The footer shows the account email muted, with Disconnect in a ••• menu.
- **Privacy wording:** updated in the extension README, the Connect screen and the privacy page to mention the tab title and icon.

### D-036: Create a collection from the extension popup
You approved adding to the extension API so a collection can be made without leaving the popup.
- **API:** new `POST /api/v1/collections` with `{ name, color? }`. It returns 201 with the new collection, or 200 with `existing: true` when you already have a collection with that name (case and spaces ignored). A retried or repeated request therefore never makes a second one. The existing endpoints are unchanged.
- **Database:** `api_create_collection(p_token, p_name, p_color)` (migration `20261216000001`) is SECURITY DEFINER like `api_save_post`:
  - the token identifies the user;
  - it writes only to the personal library (`workspace_id is null`);
  - names are trimmed, 1–60 characters; colours are checked by the existing constraint;
  - it's rate-limited to 20 per minute per user;
  - the new collection goes to the end of your list.
- **Popup:** a "+" button beside the collection picker opens an inline name field with Create and Cancel. Enter creates (it never saves the link); Escape cancels. Create shows "Creating…" while it runs, then selects the new collection and gives it the next colour in turn. Errors appear under the field and say the collection wasn't created; an expired connection goes to Connect, as for saving.
- **No new permissions:** the extension already talks to the web app's origin.

### D-037: Popup states, saving from LinkedIn pages, and link previews
You asked for a cleaner popup, saving from LinkedIn's feed, and rich previews for every kind of link. Three parts conflicted with earlier rules; you chose:
- **No Save buttons on LinkedIn** (your original rule, and LinkedIn's extension policy, D-021). Instead, opening the popup on a LinkedIn page that isn't one post asks the existing content script which posts are on screen. It answers with their public IDs and positions only, found the same way as the right-click lookup (an ID attribute, or the one permalink in an `<article>`). Nested cards (reshares) and comment IDs are skipped. Messaging pages are never asked. No MutationObserver is needed: nothing is added to the page, and the check runs only when you open the popup.
- **LinkedIn previews stay link-only** (D-033, D-035): kind of link, author handle from the URL, suggested title. No text, photos or thumbnails.
- **Previews for other links come from the server** (amends D-018's "the destination is not requested"). When a non-LinkedIn link is saved or previewed, the web app requests it once, with the short-link resolver's SSRF rules (`server/safe-fetch.ts`): public addresses only, checked at every redirect, connection pinned, LinkedIn never requested, 768 KB / 6 s caps, no cookies. It reads Open Graph, Twitter Card, standard meta, JSON-LD and Highwire `citation_*` tags. GitHub repositories use the public REST API (falling back to the page's tags), YouTube uses oEmbed plus the duration from the watch page, and arXiv PDFs use the abstract page.
- **Storage:** `saved_posts.preview` (jsonb, at most 16 KB) and `preview_fetched_at` (migration `20261217000001`). They're written after the response (`after()`) with the saver's own access: RLS in the web app, `api_set_post_preview` for the extension's token (personal items only, rate-limited). It's display data with the same trust as a typed title, so the app re-validates it when reading (`parseStoredPreview`: https images only, known fields, length caps). Refreshing it isn't an edit, so "last edited" ignores it. Nothing found is recorded too, so it isn't refetched on every visit. Items saved earlier get a preview the first time they're opened, and an editor can refresh it.
- **Nothing invented:** a field is shown only if the page or API states it. YouTube thumbnails are shown only when oEmbed confirms the video exists. There's no duration or stars unless the source gives them.
- **Same preview everywhere:** one formatter (`previewMeta`) builds the facts line ("vercel/next.js · JavaScript · ★ 144K", "Rick Astley · 3:33", "Ashish Vaswani, Noam Shazeer et al. · arXiv.org · PDF") for the popup (`GET /api/v1/posts/preview`), the library cards and the detail page. Images keep the source's shape (16:9 video, 1.91:1 links) and are cropped, never stretched.
- **Popup states:** no decorative ↗ arrows, and a text-only Library link. **Saved to Postshelf** shows a small check, the title with a source label, and one **View in Library** button; **Already in your library** follows the same layout. Unsaveable links say "This link can't be saved" with the reason and a paste field.
- **Follow-up (same day):**
  - The popup's preview icon is now the same plain outline glyph the web app uses for each source (globe, document, branch, play), and the LinkedIn mark for LinkedIn. It replaces site favicons and letter monograms, so the extension no longer reads the tab's favicon.
  - GitHub previews include the repository page's own social image (`opengraph.githubassets.com`).
  - Items saved before previews existed are filled in the background while they're shown in the Library or on the Overview: six at a time, each tried once, LinkedIn never sent, within the per-user rate limit.
