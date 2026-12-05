# Test report

_Last run: 2026-12-05 (session 2), Windows 11, Node 22.17, local Supabase (Postgres 17.12), Chromium headless shell (Playwright) + Microsoft Edge for the extension spec._

| Suite | Command (in `web/`) | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | ✅ 0 errors (TS strict) |
| Lint | `npm run lint` | ✅ 0 errors, 0 warnings |
| Unit | `npm test` | ✅ **38 / 38** passed (7 files) |
| Integration (RLS, account deletion, API tokens) | `npm run test:integration` | ✅ **29 / 29** passed (2 files) |
| End-to-end | `E2E_BASE_URL=http://localhost:3100 E2E_EXTENSION_CHANNEL=msedge npx playwright test` against `next start` | ✅ **9 / 9** passed (production build) |
| Production build | `npm run build` | ✅ 22 routes compiled |
| Generated DB types vs DB | `supabase gen types … \| diff` | ✅ in sync |
| CI on GitHub | `.github/workflows/ci.yml` | ✅ green on first push: both jobs, including the extension E2E on Linux bundled Chromium ([run](https://github.com/HarshitaShibe/Linkedin/actions/runs/47519374755)) |

## What is covered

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
