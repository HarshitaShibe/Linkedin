# Test report

_Last run: 2026-12-07, Windows 11, Node 22.17, local Supabase (Postgres 17.12), Chromium headless shell (Playwright) + Microsoft Edge for the extension spec._

| Suite | Command (in `web/`) | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | ✅ 0 errors (TS strict) |
| Lint | `npm run lint` | ✅ 0 errors, 0 warnings |
| Unit | `npm test` | ✅ **154 / 154** passed (23 files) |
| Integration (RLS, account deletion, API tokens, sharing, workspaces, inbox, search, edit times, pins, private notes and discussion, link source, link previews) | `npm run test:integration` | ✅ **99 / 99** passed (11 files) |
| End-to-end | `E2E_BASE_URL=http://localhost:3100 E2E_EXTENSION_CHANNEL=msedge npx playwright test` against `next start` | ✅ **18 / 18** passed (latest run against the dev server on :3000; earlier runs on the production build) |
| Production build | `npm run build` | ✅ 22 routes compiled |
| Dependency audit | `npm audit` | ✅ 0 vulnerabilities |
| Generated DB types vs DB | `supabase gen types … \| diff` | ✅ in sync |
| CI on GitHub | `.github/workflows/ci.yml` | ✅ green on first push: both jobs, including the extension E2E on Linux bundled Chromium ([run](https://github.com/HarshitaShibe/postshelf/actions/runs/47519374755)) |

## What is covered

**Product refinement (2026-12-07, D-033)**
- Unit `source.test.ts`: LinkedIn, YouTube and GitHub on any subdomain; every listed research host is a paper; look-alike hosts (`linkedin.com.evil.test`, `mygithub.com`) and invalid URLs fall back to articles and links.
- Integration `source.test.ts`: the generated `saved_posts.source` column equals `lib/source.ts` for every listed host, ports and upper-case hosts included; the list filter and `search_posts(p_sources)` narrow by source; the column can't be written. The existing "last edited" test caught that the new generated column counted as an edit; the trigger now ignores it.
- E2E `library.spec.ts`: Overview quick save opens the dialog with the link and clears the field; three sources saved; source chips filter (including an empty source) and show their pressed state; list view survives a reload; the post page says the link is kept, not a copy of the post.

**My Notes (2026-12-07, D-034)**
- E2E `library.spec.ts`: a note written on the post page appears in My Notes, with its item; search finds it, and a search that matches nothing shows "No notes match".
- E2E `collaboration.spec.ts`: in a workspace, the editor sees their private note marked Private; the owner's My Notes shows no notes, and never the editor's private text.

**Extension popup (2026-12-07, D-035)**
- Unit `extension-preview.test.ts`:
  - LinkedIn previews use the link's kind and author handle and never the tab's title (which holds post text).
  - Other sites use the tab title without the site suffix, plus the https favicon; a right-clicked link gets a monogram.
  - Missing metadata falls back to the host, with an empty title field.
  - Pages are compared without fragment or trailing slash; tags are normalised, duplicates skipped, at most 20.
- E2E `extension.spec.ts`: preview text; tag chips by comma, Enter, Backspace and remove button with duplicates skipped; notes collapsed until "Add a note"; empty-title error; Ctrl+Enter save and "Saved to Postshelf"; website preview; expired connection message after revoking. Screenshots: `popup-form.png`, `popup-website.png`, `popup-saved.png`.

**Popup states, LinkedIn pages and link previews (2026-12-08, D-037)**
- Unit `link-preview.test.ts`:
  - Open Graph, Twitter Card, `<title>`, JSON-LD articles (author names, never profile URLs) and `citation_*` papers (First Last authors, venue, PDF, date).
  - Insecure and `javascript:` images are dropped; long text is capped; empty pages give only the type.
  - Stored previews are re-validated, and bad fields dropped.
  - The facts line for each type; YouTube IDs, GitHub repositories and arXiv PDF mapping.
- Unit `link-metadata.test.ts`, with a fake network:
  - Local, private, metadata and non-default-port targets are refused without connecting.
  - LinkedIn is never requested, even via a redirect; every hop is checked; loops and long chains stop.
  - Only allowed content types are read, up to a byte cap.
  - GitHub via the API, and via page tags when the API is limited (no stars then). YouTube via oEmbed plus duration; no thumbnail for an unknown video.
  - arXiv PDF goes to its abstract page; a bare PDF is only marked as a PDF; failures return null.
- Unit `resource-preview.test.tsx`: images keep 16:9 or 1.91:1 with `object-cover` and disappear if broken; the duration isn't repeated; LinkedIn items never fetch; an older item fetches once when opened.
- Unit `extension-preview.test.ts`: LinkedIn page kinds; position wording; the main post on screen; the Saved screen's source label.
- Integration `link-preview.test.ts`:
  - The owner can store a preview without changing "last edited"; other users can't read or write it.
  - `api_set_post_preview` works only on the token owner's personal items; a bad token → `28000`.
  - A nothing-found result is recorded; non-objects and over-16 KB values → `23514`.
- E2E `extension.spec.ts`, on local LinkedIn mocks (real LinkedIn is never contacted):
  - Feed: three posts listed by position, the middle one focused, LinkedIn's page unchanged; picking one saves it.
  - Company page with one post: straight to the form. Profile with none in view: guidance with the paste field focused. Pasting an already-saved post gives "Already in your library".
  - Messaging: never asked. An unreachable tab: reload advice. A private address: "This link can't be saved".
  - Saved screen: source label, "View in Library", no ↗.
  - Screenshots: `popup-linkedin-feed.png`, `popup-linkedin-profile.png`, `popup-saved.png`.
- Checked by hand (not automated, since it needs the internet): real previews for GitHub, YouTube, arXiv, Nature and MDN in the popup, library cards and detail page.

**New collection from the popup (2026-12-07, D-036)**
- Integration `api-tokens.test.ts`: `api_create_collection` creates in the token owner's personal library (trimmed name, chosen colour, placed last); the same name in any case returns the existing one (`existing: true`) without a duplicate; another user's same-named collection is never matched; empty, blank and 61-character names → `22023`; an unknown colour is refused; a bad token → `28000`.
- E2E `extension.spec.ts`: "+" opens the name field focused; Enter on an empty name shows "Name the collection." and saves nothing; Enter creates "Quick list" and selects it without saving the link; an existing name in other case selects that collection with no duplicate option; Escape cancels without creating; the saved item shows "Quick list" in the library. Screenshot: `popup-new-collection.png`.

**Unit (Vitest + Testing Library)**
- `linkedin-url`: share vs feed vs mobile vs country-subdomain URLs collapse to one key; URL-encoded URNs; ugcPost/share URNs; articles/newsletters/events; tracking params stripped; rejects look-alike hosts (`linkedin.com.evil.com`), credentials in URL, `lnkd.in`, profile/feed pages, `javascript:`, >2048 chars; title + author suggestions.
- `validation`: trimming/nulling, length limits, enum colors, tag `#` stripping, max 20 tags, search-param parsing drops invalid values instead of throwing, LIKE escaping.
- `safe-redirect`: blocks absolute URLs, protocol-relative, backslash tricks, `javascript:`, CRLF injection.
- `utils`: relative time, pluralisation.
- `export`: CSV quoting (commas, quotes, newlines), formula-injection guard (`=`, `+`, `-`, `@`, tab, CR), BOM + CRLF, tags joined.
- `csp`: nonce in `script-src` with `'strict-dynamic'`, no `unsafe-inline` scripts, Supabase origin in `connect-src`, dev-only `unsafe-eval`/websockets, `upgrade-insecure-requests` only on https, unique nonces.
- `TagPicker` component: filtering + Enter to select, inline creation via server action, Backspace removes last tag.

**Integration — RLS & schema (two real users via PostgREST, `tests/integration/rls.test.ts`)**
- Profile auto-created on sign-up.
- Owner reads own data with joins; other user sees **nothing** in any table; anon gets nothing and can't insert.
- Other user's UPDATE/DELETE affect 0 rows; inserting rows with someone else's `user_id` → `42501`; re-assigning ownership → `42501`.
- Composite FKs: can't file a post into another user's collection, can't attach another user's tag (direct insert and via RPC).
- `set_post_tags` refuses another user's post.
- Duplicates rejected per user (`23505`) but allowed across users; case-insensitive unique collection/tag names per user.
- DB rejects non-LinkedIn URLs, blank titles, invalid colors (`23514`).
- `dashboard_stats` counts only the caller's rows; search column works and is isolated.
- Deleting a collection keeps posts (collection nulled, owner intact).
- Rate limiter: allows N, blocks N+1, per-user buckets, anon denied; `rate_limits` table not directly accessible.
- Deleting a user cascades all their data.
- `delete_my_account()`: removes only the caller (and their rate-limit buckets); anon can't call it.

**Integration — API tokens (`tests/integration/api-tokens.test.ts`)**
- Token shown once (`psk_` + 48 hex), stored only as a hash; `token_hash` column unreadable by clients.
- Users can't list, insert or revoke other users' tokens; anon can't create tokens.
- `api_library` returns only the owner's collections/tags and updates `last_used_at`.
- Malformed, unknown, upper-cased and revoked tokens → `28000`.
- `api_save_post` saves into the owner's library, creates tags case-insensitively (stripping `#`), detects duplicates; `api_find_post` finds it; other users see nothing.
- Can't save into another user's collection (`23503`); DB URL constraint still applies (`23514`).
- Internal helpers (`_api_user`, `_consume_rate_limit`) not callable by clients; max 10 tokens per user.

**E2E (Playwright, real app + real local Supabase)**

`core-flows.spec.ts`:
1. Signed-out access to `/posts?favorites=1` → redirected to `/login?next=…`.
2. Wrong credentials → generic "Incorrect email or password."
3. Full workflow: sign up → empty dashboard → invalid URL rejected → save post (title auto-suggested, tag created inline, notes) → same post via a different URL form flagged as duplicate & save disabled → create collection → save post into it → collection-scoped search → library search by notes text → no-results state → tag filter → favorite → Favorites view → archive → Archive view → edit title + move collection from detail page → delete with confirmation → sign out → **second user gets 404 on first user's post URL and sees an empty library**.

`password-reset.spec.ts`: forgot password → email read from Mailpit → link → set new password → old password rejected, new one works; unknown email gets the same neutral response.

`account.spec.ts`: export CSV and JSON (contents checked) → delete account (requires typing DELETE) → signed out with confirmation banner → can't sign in again; `/api/export` returns 401 when signed out.

`security.spec.ts`: CSP header with a fresh nonce per request, nonce present on the inline theme script, security headers (HSTS, XFO, nosniff, Referrer-Policy, Permissions-Policy), theme still applied, and **zero CSP violations** across landing → login → dashboard.

`extension.spec.ts` (loads the real unpacked `extension/`): service worker ID matches the manifest key → popup shows Connect → unknown extension ID refused by the web app → connect → save from the popup with collection, tags, notes → same post via feed URL shows "Already saved" → profile URL shows "Not a LinkedIn post" → post appears in the library with tags and collection → revoke token in Settings → popup asks to reconnect. Side panel: API present and the manifest path accepted; a URL handed over while the panel is open, and one handed over before it loads, are shown in an editable field and consumed (not reused); edit → Continue → save with collection and tag; an invalid pasted link is explained; both saves appear in the web library. Screenshots `popup-form.png` and `panel-form.png` checked by eye. The real right-click menu can't be driven by Playwright and is checked by hand.

**Manual visual check** (production build, screenshots): dashboard with data, posts grid, duplicate warning in dialog, dark mode list + detail, mobile (390px) dashboard, landing page.

## Not yet covered / outstanding

- Google OAuth (needs credentials).
- Extension toolbar click reading the active tab URL (E2E uses the `?url=` path the context menu uses).
- Pagination beyond 30 posts, custom-order move up/down, bulk scenarios.
- Cross-browser (Firefox/WebKit) and automated accessibility audit (axe).
- Load/performance testing.

## Bugs found and fixed this session

| Bug | Fix |
|---|---|
| `<Select>` lost its background: `tailwind-merge` treated `bg-[length:…]` as a colour and dropped `bg-surface` | switched to Tailwind v4 `bg-size-*` / `bg-position-*` utilities |
| Dashboard greeting used server UTC time ("Good morning" at 4 pm IST) | greeting computed on the client from local time |
| Collection-scoped search was invisible to users | search box placeholder/label switch to "Search in this collection…" on collection pages |
| Keyboard hint badges shown on mobile | hidden below `sm` |
| React Compiler lint: setState inside effects in post form | derived validation state during render; only the async duplicate check sets state |

## Bugs found and fixed in session 2

| Bug | Fix |
|---|---|
| `npm run db:types` truncated `database.ts` when the Supabase CLI wasn't on PATH (shell redirect ran first) | `scripts/gen-db-types.mjs` writes the file only on success |
| "Password updated" toast shown twice under React Strict Mode | toast given a stable id |
| Password reset email link to port 3100 refused by Supabase | `localhost:3100` added to `additional_redirect_urls` |

## Session 2, later: any-link saving and short-link resolution

- **Unit `save-url.test.ts`:**
  - Any http(s) link is accepted. Tracking removal is known-list only, and site-specific removal applies only on that site.
  - Equivalent URLs share one duplicate key (www, scheme, param order, trailing slash, fragment), while `#/` app routes stay distinct.
  - Refused: `javascript:`, `ftp:`, `data:`, credentials, localhost/private/metadata hosts, and hex/decimal IP tricks.
  - LinkedIn rules are kept, and look-alike hosts are not treated as LinkedIn.
  - Redirect wrappers are unwrapped offline, including when they wrap `javascript:` or private targets. Short links are detected; title suggestions work.
- **Unit `url-resolver.test.ts`** (fake DNS and HTTP):
  - Address blocking for IPv4 and IPv6, including mapped, NAT64, 6to4 and ULA metadata addresses. Public addresses are allowed.
  - The destination is not requested (LinkedIn never is). Chains and relative redirects work.
  - Private DNS is refused, even when only one of several addresses is private.
  - Every redirect target is checked: metadata IP, localhost, a shortener that resolves privately, `javascript:`, `file:`, non-default ports.
  - Loops, too many redirects, 404s, non-redirects, missing Location, refused connections, NXDOMAIN, and hop and DNS timeouts are all handled.
- **Unit `link-intake.test.ts`:** a resolved short link keeps its original; a failed one is saved with a warning; a short link to an unsavable page is refused; the rate limit stops network work; client-supplied originals are accepted only if they are short links.
- **Unit `extension-capture.test.ts`:** the extension picks the link first, then a selected URL, then the page URL.
- **Real network (manual, once):**
  - `youtu.be/…` resolved to `youtube.com/watch?v=…` in 1 hop.
  - Unknown bit.ly and lnkd.in slugs reported HTTP 404.
- **Integration:**
  - The DB refuses non-web URLs and bad `original_url`.
  - `api_save_post` stores `original_url` (not when it equals `url`), and `search_text` includes the URL.
  - `api_consume_rate_limit` works per token, refuses unknown tokens and allows only `api.*` actions.
- **E2E:**
  - Web form: refuses `javascript:` and private addresses; saves an example.com link with the title suggested, tracking removed, the site shown on the card and "Open on example.com"; detects a duplicate across http/www/tracking variants; finds it by searching the site name.
  - Extension panel: saves a link from another site with "Removed tracking" shown, and refuses the metadata address.
- **Not automated:**
  - The real right-click menu on links, selections and pages.
  - Resolution of a real short link through the whole UI (the E2E tests avoid outside network access).

## Session 2, later: universal right-click and LinkedIn post detection
- **Unit `extension-capture.test.ts`:**
  - The priority order: link → image → video file → embedded player page → selected URL → page.
  - blob:, data: and mailto: are skipped with a note; a click with no address at all is handled.
  - LinkedIn post detection is asked for only on LinkedIn, and only for page clicks or profile links inside posts.
- **Unit `extension-linkedin-post.test.ts`** (the real content script, run in jsdom on a mock feed):
  - The post is found from an ID attribute, from deep inside the card, from the author link, and from a comment.
  - The post is found from the card's permalink, including URL-encoded ones and shared posts marked as cards.
  - It returns nothing for a card linking to two posts, outside posts, next to a post, or near a permalink outside a card.
  - It ignores other message types and other extensions.
- **Unit `save-url.test.ts`:** YouTube embeds become watch links (with the `start` time) and match the same video's other links as duplicates.
- **E2E `extension.spec.ts`:**
  - **Panel:** the "Finding the post…" state, then the post. Source hints for an image, a page with a fallback note, and "nothing to save".
  - **Mock LinkedIn feed:** served locally with `context.route`, with all other linkedin.com requests blocked, so the real LinkedIn is never contacted. The real extension identifies the right-clicked post (ID attribute, author link, permalink card), returns nothing outside posts, and leaves the page's HTML unchanged.
- **Found and fixed while testing:** right-clicking outside any post returned a nearby post's link. Detection now stops at feed-level containers and at elements containing other posts, and uses permalinks only of enclosing post cards.
- **Not automated:**
  - Clicking the Chrome menu item itself; Playwright can't open native menus.
  - The real LinkedIn markup, which may differ from the mock. Please try it on your feed.

## Session 2, later: shareable collections (D-025)
- **Integration `sharing.test.ts`** (owner, invitee, outsider and anonymous, through the real API):
  - Only the owner can create, reset or turn off a link. Enabling twice keeps the link.
  - The link shows only shared fields: no notes, no archived posts, no posts from other collections, no owner email or ID. Wrong or malformed tokens get nothing. Old links stop working after a reset or when sharing is off.
  - Link tokens can be read only by the owner and can't be written directly. Sharing never opens `collections` or `saved_posts` to others.
  - Invites: owner only; email checked and normalised; you can't invite yourself; an address without an account gets the same answer.
  - Only the invitee sees and answers the invitation, and has no access before accepting. After accepting: that collection only, read-only; members can't add members.
  - Leave, remove and cancel work; declining gives no access; deleting the collection removes links, invites and members.
- **Unit `shared-collection.test.ts`:** the payload parser drops unknown fields; share URLs; token format; email normalisation.
- **E2E `sharing.spec.ts`:** the owner saves a post with a note, turns on the link and invites a second account. Signed out, the link shows the post without the note and has `noindex`. The invitee accepts from Shared with you and sees the read-only view. The link stops working when turned off, and access goes when the owner removes the viewer.
- **Not automated:** invitation emails (none are sent yet).

## Session 2, later: workspaces (D-026)
- **The 45 existing integration tests passed unchanged after the migration**, so the personal library behaves as before.
- **Integration `workspaces.test.ts`** (owner, admin, editor, viewer and an outsider):
  - The creator becomes owner. Editors add collections, posts and tags; the rows are owned by the workspace owner, with `created_by` set to the editor.
  - Duplicates are checked per library: the same link can be in a personal library and in a workspace, but not twice in one workspace.
  - Every member reads workspace content; outsiders read and write nothing. Viewers can't insert, update or delete anything, rename the workspace or invite people.
  - Personal libraries stay private from co-members. Rows can't move between libraries or reference another library's collections or tags, and nobody can write into a workspace they don't belong to.
  - `dashboard_stats` counts one library at a time.
  - Role rules: admins manage editors and viewers; only the owner manages admins; nobody changes the owner; members can't be added or promoted by writing the table directly.
  - Invitations: only the confirmed invited email sees and accepts them; declining gives no access; inviting an existing member is reported.
  - Removing and leaving work, and the owner can't leave. Content from a member who deletes their account stays, with `created_by` cleared. Only the owner can delete the workspace, which removes all its content and leaves the owner's personal library alone.
- **Unit `workspaces.test.ts`:** which roles each role can assign and manage (mirroring the database), and workspace input validation.
- **E2E `workspaces.spec.ts`:**
  - Ada creates a workspace from the switcher, invites a viewer and saves a post (the form says notes are visible to the workspace). Her personal library stays empty.
  - The viewer joins from Shared with you and sees "View only": no Save, favourite or Edit controls, but the post and its note are visible, and the members list shows the owner.
  - Ada deletes the workspace (the button stays disabled until she types its name). The viewer is switched back to their personal library, and the post is gone.
- **Not automated:** the editor and admin screens in the browser (their rules are covered by the integration tests).

## Session 2, later: Smart Inbox (D-027)
- **Unit `inbox-suggest.test.ts`:**
  - Word handling: stopwords, plurals and numbers.
  - Suggestions from the same author (case and space differences ignored) and from the same website (LinkedIn ignored), each with its reason.
  - Matches on collection and tag names; a collection's description needs two matching words.
  - Ranking and caps; deleted collections and tags are ignored; nothing is suggested without evidence.
- **Integration `inbox.test.ts`:**
  - A post saved without a collection enters the inbox; with a collection or archived, it doesn't. The client can't override either on insert.
  - Filing, archiving, done and undo work; editing other fields keeps the inbox state.
  - Saves from the extension API follow the same rules, and each workspace has its own inbox.
- **E2E `inbox.spec.ts`:**
  - A post filed in a collection stays out of the inbox; two unfiled posts go in, and the sidebar count shows 2.
  - The Growth ideas suggestion appears with "1 post by Jane Doe is here" and is preselected.
  - File removes the post (the count drops); Undo brings it back.
  - A post from another website gets no suggestion and can be marked done. "Mark all as done" gives Inbox zero, and the posts remain in All posts.
- **Found while testing:** a post on the same website as a filed post got a suggestion. That's the designed behaviour, so the test was adjusted. Also, hovering over a toast keeps it open, so a stack of toasts can cover the inbox buttons briefly; I noted it as a possible UX tweak.

## Session 2, later: Advanced Search (D-028)
- **Unit `search-query.test.ts`:**
  - Words, phrases and exclusions; every operator and alias, including quoted values.
  - `is:`, `has:` and dates, with warnings for bad values. Unknown operators and URLs stay text; it never throws.
  - Round-trip with `formatSearchQuery`; highlighting (regex characters escaped) and excerpts.
- **Integration `search.test.ts`:**
  - Words match anywhere, by stem ("experiment" finds "experiments"), as partial words and in links; title matches rank first.
  - Phrases, exclusions, `title:` and `notes:`; authors; sites, including subdomains but not look-alike suffixes; tags (all-of); collections; unsorted.
  - Favorites, archive scope, `has:` and inclusive date ranges.
  - Sorting and paging with the total.
  - Searches stay within one library and never return other users' posts; anonymous calls are refused. LIKE wildcards in input are treated as text.
- **E2E `search.spec.ts`:**
  - A stemmed match inside notes shows a highlighted "In your notes" excerpt, sorted by Best match.
  - `author:"Jane Doe" -hiring` gives chips; removing one updates the URL.
  - A bad `is:` value shows a warning.
  - The Advanced form is prefilled from the box and builds `site:`; the Search tips dialog opens.
- **Flake found and fixed:** under a full parallel run, the test typed into the search box before the previous search had finished loading. The helper now waits for each search's URL.
- **Environment:** one full run had a test fail with `ENOSPC`: drive C: had about 80 MB free. I removed the regenerable production build output (`.next` cache, server and static); the dev server's folder was left alone. The affected specs then passed on a rerun. **Drive C: needs more free space** (see PROJECT_STATUS).

## Session 2, later: UX audit fixes (D-029, `UX_AUDIT.md`)
- **Unit `safe-action.test.ts`:**
  - Results and arguments pass through unchanged.
  - A failed request becomes `{ ok: false }`, with an "offline" message when the browser is offline.
  - Next.js redirect errors still propagate.
- **Integration `post-updated.test.ts`:**
  - Opening, reordering and clearing from the inbox keep `updated_at`.
  - Editing notes, title, favorite or archive moves it.
  - `search_posts` sorts by `updated`.
- **E2E `ux.spec.ts`:**
  - Quick Save focuses the Link field and keeps optional fields behind "More details"; the inbox prompt appears.
  - New collections show as Private.
  - Notes autosave survives a reload; the collection picker moves the post.
  - Opening the original adds it to Continue reading.
  - A request aborted by the network shows an error toast, keeps the page and rolls the star back.
  - Bulk: move two posts, undo (posts return to the inbox), confirmed delete, Esc leaves select mode.
  - Turning on link sharing updates the header and card badges.
- **Existing E2E specs updated:** optional fields are opened via "More details" first; notes on the post page are a field (`toHaveValue`); the Share button uses an exact name (the new "Shared with…" badge is also a button).
- **Manual checks in the browser (local, demo account from `web/scripts/seed-demo.mjs`):** every fix above, at 1280 × 800 and 375 × 812.
- **Not run locally:** the production build. Drive C: has about 160 MB free, and a build needs more. Typecheck and lint pass locally; CI runs the build.

## Pinned collections (D-030)
- **Integration `pins.test.ts`:**
  - Pin and unpin your own collection.
  - You can't pin a collection you can't see, or pin on someone else's behalf (42501).
  - A workspace viewer can pin a team collection; the owner can't see or remove that pin.
  - Deleting the collection removes its pins.
  - The limit is 50 (23514).
- **E2E `ux.spec.ts` (extended):** pin from the collection card; it appears under "Pinned collections" on the Overview; unpin from the collection page; the Overview hint comes back.
- **Manual check in the browser:** a pinned collection moves to the top of the sidebar with a pin marker and appears on the Overview.
- **Environment:** a run hit `ENOSPC` because drive C: was full. I cleared the dev server's regenerable cache (`web/.next/dev/cache`, 454 MB), restarted the dev server and reran: all passed.

## Personal notes + collaboration (D-031)
- **Integration `discussion.test.ts` (11):**
  - Private notes are visible only to their writer (not the owner, not outsiders).
  - You can't write them for someone else, on a post you can't see, or on a personal post (42501).
  - Others can't change or delete yours.
  - Author and workspace come from the database, whatever the client sends.
  - Members read the discussion; outsiders don't.
  - Viewers can't comment; nobody can comment on a personal post (23514).
  - Only the author edits; `edited_at` is set; changing `author_id` is refused (42501).
  - Viewers can't delete; admins and authors can.
  - Blank comments are refused.
  - Leaving the workspace removes your private notes and your access, and your comment stays.
- **E2E `collaboration.spec.ts`:** owner, editor and viewer in one workspace.
  - The editor's private note autosaves and survives a reload; the owner and viewer see an empty private-notes field.
  - The editor comments and edits ("edited" shown).
  - The viewer reads the comment, with no buttons and no composer.
  - The owner deletes it as an admin.
- **Bug found by the E2E spec and fixed:** saving private notes failed with "You can't add private notes to this post", because the upsert needed UPDATE rights on key columns that aren't granted. It now updates, then inserts.
- **Manual check in the browser (demo account):** posting, editing and deleting a comment on the seeded team post.

## Clean-up and error scan (D-032)
- **E2E `account.spec.ts` (extended):** a second browser window signed in to the same account is signed out with "that account no longer exists" after the account is deleted in the first, and a later visit goes to sign-in.
- **Manual check:** created a local account in the browser, deleted it in the database, reloaded: signed out with the message.
- **Error scan:**
  - Browser console on Overview, Posts, search, post page, collection, Inbox, Tags, Settings and Shared with you: no errors.
  - HTTP sweep of all app routes: all 200, except the expected 404s.
  - npm audit: 0 vulnerabilities.
  - Unused-code scan: no unused files.
  - `node --check` passes on every extension script.

## 2026-12-08: clean icons, page images, background previews
- Unit `extension-preview.test.ts`: each source gets its own icon name (LinkedIn, website, paper, GitHub, YouTube); unknown sources fall back to the website icon; no favicon URL ever reaches the preview.
- Unit `link-metadata.test.ts`: GitHub API previews carry the repository's social image.
- Unit `resource-preview.test.tsx`: `PreviewBackfill` asks for previews in batches of six, tries each item once and refreshes the page once when something was filled.
- E2E: all 18 pass. The popup screenshots show the globe glyph for a website and the LinkedIn mark for a post.
- Checked by hand in the browser: an older GitHub, MDN and YouTube item each got its image on the Library page, and the console stayed clean.

## 2026-12-11: launch tooling
- Unit `extension-build.test.ts`:
  - the store build allows only the given origin, has no dev key, and mentions no local address in any file;
  - the zip unpacks;
  - `--keep-key` keeps the key;
  - bad origins (http, a path, a port, not a URL, missing) are refused;
  - the source folder is untouched.
- By hand:
  - the store build loads in Edge with no errors and opens on "Connect your library";
  - the backup workflow's encrypt → decrypt round trip gives back the original files.
- Not tested yet: the backup workflow's dumps against a real Supabase project. They run once the secrets exist; use **Run workflow** once.
