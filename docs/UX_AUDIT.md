# Postshelf UX audit

**Date:** 2026-12-05
**Audience:** LinkedIn power users who save valuable posts and struggle to find them later.
**Product promise:** Discover → Save → Organise → Retrieve → Revisit. Save in seconds, retrieve in seconds.

## How the audit was done
- I used the real app (local dev server and local Supabase) in a browser, signed in as a demo account with a realistic library: 12 posts, 3 collections, 6 tags, an inbox, favourites and an archived post.
  - The account comes from `web/scripts/seed-demo.mjs`, which only runs against a local Supabase.
- I checked every page in the app: Overview, All posts, Inbox, Favourites, Archive, Tags, Collections, a collection, a post, Shared with me, Workspace and Settings, plus the public shared page and the auth pages.
- I tested the key journeys by hand:
  - saving a new link with nothing else filled in;
  - saving a duplicate;
  - opening a post, starring it and editing it;
  - filing from the inbox;
  - searching.
- I checked layouts at 1280 × 800 (desktop) and 375 × 812 (mobile).
- I simulated a lost connection by making the page's network requests fail.
- The existing automated suites (98 unit, 70 integration and 15 E2E tests) already cover CRUD, permissions, sharing, workspaces, the inbox and search. This audit looks at what those tests don't judge: friction, clarity and failure behaviour.

## What already works well
| Journey | Finding |
|---|---|
| Save with only a link | ✅ The title is suggested from the link; Enter saves; the post appears at the top of the Overview and the inbox. |
| Save a duplicate | ✅ Detected as you type: "Already saved as …" links to the existing post. |
| Search | ✅ Ranked, with operators, chips, highlighting and "Best match" (D-028). |
| Delete / archive | ✅ Delete asks for confirmation; archive and inbox filing can be undone. |
| Sharing | ✅ Link and invite sharing, revocation, and role-gated workspaces, enforced by RLS and covered by tests. |
| Mobile | ✅ The sidebar becomes a drawer, filters wrap, and cards and the post page read well at 375 px. |
| Honesty | ✅ No fake numbers: stats, counts and suggestions all come from the user's own data. |
| Permissions | ✅ Manual saving needs no extension and no LinkedIn access. |

## The five biggest problems (in priority order)

### 1. A dropped connection replaces the whole page with an error screen
- **Problem:** Server actions throw on the client when the network fails. Every call site awaited them inside a transition without a `catch`, so the throw reached the route's error boundary.
  - Example: starring a post while offline replaced the post with "Something went wrong".
  - Nothing tells the user they're offline.
  - Any unsaved typing is lost.
- **Why it matters:** "Lose internet → clear error and safe retry" is a core requirement, and this is a trust breaker.
- **Intended experience:**
  - Failed requests become a normal error toast ("You're offline — nothing was changed. Try again when you're back online.") and the page stays put.
  - Optimistic changes roll back.
  - A small banner shows while the browser is offline.

### 2. Notes and organising need a full edit dialog, with no autosave
- **Problem:** On a post's page, notes are read-only text. Adding a takeaway, moving the post to a collection or changing tags means opening the full "Edit post" form, scrolling and pressing Save.
  - Separately, merely opening a post (which records "Last opened") also changed its "Last edited" time.
- **Why it matters:** "Add a note → autosave with clear save status" and "Change collection → updates everywhere immediately". Notes are what make a saved post retrievable later.
- **Intended experience:**
  - Notes are edited in place and saved automatically after a short pause, with a visible status: Saving… / Saved / Couldn't save — Retry. Nothing typed is lost if a save fails.
  - Collection changes from a menu on the page, effective at once.
  - "Last edited" only changes when content changes.

### 3. No way to organise many posts at once
- **Problem:** The library has no selection or bulk actions. Filing 20 posts into a collection takes 20 menus.
- **Why it matters:** Power users save in batches. "Bulk selection and actions" is part of My Library.
- **Intended experience:**
  - A "Select" mode in any post list (checkboxes on cards, plus select-all for the posts shown).
  - A sticky action bar: Move to collection, Add tag, Favourite, Archive and Delete.
  - Delete asks for confirmation; Archive and Move can be undone.
  - Actions are permission-checked on the server; viewers never see them.

### 4. The Overview doesn't help you continue, and Quick Save starts on the wrong field
- **Problems:**
  - The Overview shows totals and recent saves, but not what you were reading ("Continue where you left off"), and not that posts are waiting in the inbox.
  - Opening Save put keyboard focus on the dialog's Close button, so you had to click into the Link field before pasting.
  - The Save form shows every optional field at once, making a 2-second save look like a form to fill in.
- **Why it matters:** Save in seconds; retrieve in seconds. The first screen should answer "what's next?".
- **Intended experience:**
  - The Overview gets "Continue reading" (recently opened posts) and an inbox prompt when there's anything to organise.
  - Save opens with the Link field focused, so paste and Enter is the whole flow.
  - Optional fields (author, "why it's worth keeping", notes) sit behind "More details", which opens automatically when editing a post that already has them.

### 5. You can't tell which collections are shared, and you can't sort by "recently updated"
- **Problem:**
  - Collection cards and the sidebar don't say whether a collection is private, link-shared or shared with people. You only find out by opening the Share dialog.
  - The library can't be sorted by recently updated.
- **Why it matters:** "Understand whether a collection is private or shared". Privacy has to be visible, not just enforced.
- **Intended experience:**
  - Each collection card shows a clear Private / "Anyone with the link" / "Shared with N people" badge (personal library only, where sharing applies).
  - The sort menu gains "Recently updated".

## Smaller findings (logged, not in the top five)
- Pinned collections (requested for the Overview): **done (2026-12-06), see D-030.**
- The post detail's metadata box can't show source metadata beyond what the user typed. This is by design: we don't scrape.
- The Tags page and the filter bar use the same tag colours, but the sidebar doesn't list tags. That's acceptable; the Tags page exists.
- Tablet (768 px) uses the mobile drawer layout. It's usable, but there's space for the sidebar. Low priority.

## Status: all five fixed (2026-12-06)

| # | Fix | How it was tested |
|---|---|---|
| 1 | Every browser-side action call goes through `safeAction` (`web/src/lib/safe-action.ts`, wrappers in `web/src/lib/actions/`). A failed request becomes a normal `{ ok: false }` toast ("…nothing was changed…"); optimistic changes roll back; Next.js redirects still pass through. An offline banner shows while the browser has no connection. | Unit (4); in the app by making requests fail: the page stays, the star rolls back, a toast explains; E2E aborts a request and checks the same. |
| 2 | Notes are edited on the post page and saved automatically (0.8 s after typing stops, and when you leave the field). Status shows Unsaved changes, Saving…, Saved, or the error with Retry; the text is kept on failure; leaving the page with unsaved text asks first. In a workspace the label says who can read the notes. A collection menu on the post page moves the post at once and rolls back on failure. Opening, reordering or clearing from the inbox no longer changes "Last edited" (migration `20261212000001`). | In the app (type, see Saved, reload, text persists; move updates sidebar counts); integration (bookkeeping vs edits); E2E. |
| 3 | **Select** in every post list: checkboxes on cards (Shift+click for a range, select all shown, Esc to stop). A bottom toolbar offers Move to…, Add tag…, Favorite/Unfavorite, Archive/Restore and Delete. Delete asks for confirmation; everything else can be undone, including putting posts back in the inbox. Server action `bulkUpdatePosts`: at most 100 ids, only posts in the current library, permission-checked by RLS, rate-limited. | In the app (move 2, undo, inbox count restored after a fix); E2E (move, undo, inbox restored, confirmed delete, Esc). |
| 4 | The Overview shows "N new posts to organise" (links to the Inbox) and **Continue reading** (recently opened originals). All dialogs now focus the intended field (the native `<dialog>` used to put focus on Close): Save opens on the Link field, so paste and Enter saves. The optional author, summary and notes fields sit behind "More details", which opens by itself when editing a post that has them or when one of them has an error. | In the app (focus check, Overview); E2E (focus, hidden optional fields, inbox prompt, Continue reading after opening a post). |
| 5 | Collection cards and the collection header show **Private**, **Shared with anyone with the link** and/or **Shared with N people** (plus pending invites). The header badge opens the Share dialog. Sharing changes refresh it at once. The share token itself is never loaded for this. The library and search gain a **Recently updated** sort (migration `20261212000002`). | In the app (turn on link sharing, badge updates); integration (search sort); E2E. |

Found while fixing: in a workspace, the Save form's notice that notes are visible to everyone had moved behind "More details". It now stays on the button, and the post page's notes label says it too.

## Product refinement (2026-12-07, D-033)

| Issue | Change |
|---|---|
| The Overview opened with four large statistics, and saving took a click into a dialog. | A one-line summary links to the library. The main element is now a quick-save field: paste a link and the dialog opens with it filled in. |
| The Inbox on the Overview was a banner with a count. | A preview of the newest three items, each with its source, linking to the item. "Organise" opens the Inbox. |
| Nothing showed where a saved link came from, and the library couldn't be narrowed by kind. | A source badge on every card and the post page, and source chips in the Library and collections. |
| Only a two-column card grid; long libraries were slow to scan. | A list view: one row per item, actions on hover, rows open on tap on phones. It's remembered per device and rendered by the server. |
| The collection name and the date competed in the card's top line. | The top line is source · author · date. The collection is a chip next to the tags. |
| Nothing said what happens if a saved LinkedIn post is deleted. | The post page says Postshelf keeps the link and your notes, not a copy, and what that means. |
| "All posts" and "Dashboard" undersold a library that holds papers, repositories and videos. | "Library" and "Overview", with item counts. |

## Extension popup (2026-12-07, D-035)

| Issue | Change |
|---|---|
| The popup was a plain stacked form; the link was a grey monospace line. | A preview card at the top shows the source, the title and the link, with a LinkedIn mark, the site icon or the site's initial. |
| Tags were one comma-separated text field. | Chips: Enter or comma adds, Backspace removes the last, × removes any, duplicates are skipped. |
| A notes box always took space. | "Add a note" opens it when wanted. |
| The save button said "Save post" and only changed to "Saving…". | "Save to Postshelf", with a spinner while saving, an animated check on success, and a clear message for duplicates and errors. |
| Disconnect sat beside the email, as prominent as the main action. | It's in a ••• menu in a muted footer. |
| An expired token silently showed the Connect screen. | The Connect screen says the connection ended and why. |
