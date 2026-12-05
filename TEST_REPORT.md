# Test report

_Run: 2026-12-05, Windows 11, Node 22.17, local Supabase (Postgres 17.12), Chromium (Playwright)._

| Suite | Command (in `web/`) | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | ✅ 0 errors (TS strict) |
| Lint | `npm run lint` | ✅ 0 errors, 0 warnings |
| Unit | `npm test` | ✅ **32 / 32** passed (5 files) |
| RLS integration | `npm run test:integration` | ✅ **18 / 18** passed |
| End-to-end | `npm run test:e2e` | ✅ **3 / 3** passed |
| Production build | `npm run build` | ✅ 17 routes compiled |
| Generated DB types vs DB | `supabase gen types … \| diff` | ✅ in sync |
| CI on GitHub | `.github/workflows/ci.yml` | ⏳ not run yet (no remote) |

## What is covered

**Unit (Vitest + Testing Library)**
- `linkedin-url`: share vs feed vs mobile vs country-subdomain URLs collapse to one key; URL-encoded URNs; ugcPost/share URNs; articles/newsletters/events; tracking params stripped; rejects look-alike hosts (`linkedin.com.evil.com`), credentials in URL, `lnkd.in`, profile/feed pages, `javascript:`, >2048 chars; title + author suggestions.
- `validation`: trimming/nulling, length limits, enum colors, tag `#` stripping, max 20 tags, search-param parsing drops invalid values instead of throwing, LIKE escaping.
- `safe-redirect`: blocks absolute URLs, protocol-relative, backslash tricks, `javascript:`, CRLF injection.
- `utils`: relative time, pluralisation.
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

**E2E (Playwright, real app + real local Supabase, `tests/e2e/core-flows.spec.ts`)**
1. Signed-out access to `/posts?favorites=1` → redirected to `/login?next=…`.
2. Wrong credentials → generic "Incorrect email or password."
3. Full workflow: sign up → empty dashboard → invalid URL rejected → save post (title auto-suggested, tag created inline, notes) → same post via a different URL form flagged as duplicate & save disabled → create collection → save post into it → collection-scoped search → library search by notes text → no-results state → tag filter → favorite → Favorites view → archive → Archive view → edit title + move collection from detail page → delete with confirmation → sign out → **second user gets 404 on first user's post URL and sees an empty library**.

**Manual visual check** (production build, screenshots): dashboard with data, posts grid, duplicate warning in dialog, dark mode list + detail, mobile (390px) dashboard, landing page.

## Not yet covered / outstanding

- Password reset flow end-to-end (implemented; needs a Mailpit-driven E2E).
- Google OAuth (needs credentials).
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
