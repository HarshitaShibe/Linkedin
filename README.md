<div align="center">

<img src="extension/icons/icon-128.png" width="72" alt="Postshelf logo" />

# Postshelf

**Never lose an idea worth keeping.**

Save the LinkedIn posts worth keeping, along with articles, research papers, GitHub repositories and YouTube videos.<br/>
File them into collections, tag them, add your own notes, and find them again in seconds.

[![CI](https://github.com/HarshitaShibe/postshelf/actions/workflows/ci.yml/badge.svg)](https://github.com/HarshitaShibe/postshelf/actions/workflows/ci.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000?logo=nextdotjs)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20Auth-3ECF8E?logo=supabase&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Extension](https://img.shields.io/badge/Chrome%20%2F%20Edge-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white)
![Tests](https://img.shields.io/badge/tests-154%20unit%20%C2%B7%2099%20integration%20%C2%B7%2018%20E2E-success)

[Demo walkthrough](#demo-walkthrough) · [Features](#features) · [Browser extension](#browser-extension) · [Privacy](#privacy-by-design) · [Run it locally](#run-it-locally) · [Docs](#documentation)

<br/>

<img src="docs/images/library.png" alt="The Postshelf library: LinkedIn posts, a GitHub repository, a YouTube video and an arXiv paper side by side, each with its own preview" width="100%" />

</div>

---

## Why Postshelf?

You find a brilliant LinkedIn post today. Three months later it's buried under a thousand others, and LinkedIn's own "Saved" list has no folders, no notes and no search.

Postshelf is a personal library for the things worth keeping:

- **One place for everything:** LinkedIn posts sit next to the articles, papers, repositories and videos they link to.
- **Your own context:** a title that makes sense to you, *why* it's worth keeping, notes, tags and collections.
- **Found again in seconds:** full-text search over everything you wrote, with operators like `author:`, `tag:` and `site:`.
- **Built to respect LinkedIn's rules:** Postshelf stores **the link and what you write**. It never scrapes LinkedIn, never asks for your LinkedIn password and never reads LinkedIn cookies. See [Privacy by design](#privacy-by-design).

> *"Postshelf" is a working name; see [DECISIONS.md › D-010](docs/DECISIONS.md).*

---

## Demo walkthrough

A tour of the app, from the first visit to sharing with a team. Every screenshot is the real app, running locally with the demo library ([how to reproduce them](#reproduce-the-screenshots)).

### 1. Start your library

The landing page explains the idea in one sentence. **Get started** creates an account with email and password or Google; there's no LinkedIn login anywhere.

<img src="docs/images/landing.png" alt="Landing page: Never lose an idea worth keeping" width="100%" />

### 2. The Overview: save in one move

After signing in you land on the **Overview**. Paste any link into *Save something worth keeping*, or press <kbd>N</kbd> anywhere in the app. Below it: what's waiting in your **Inbox**, what you **recently saved**, and what to **continue reading**.

<img src="docs/images/overview.png" alt="Overview with the quick-save box, the Inbox preview, recently saved items and continue reading" width="100%" />

### 3. Save from the browser with the extension

Right-click a post (or any link) and choose **Save to Postshelf**, or click the toolbar button. The popup shows what you're saving, suggests a title from the link, and lets you pick a collection, add tags as chips and write a note. <kbd>Ctrl</kbd>+<kbd>Enter</kbd> saves.

| A LinkedIn post | A GitHub repository | Saved |
|:---:|:---:|:---:|
| <img src="docs/images/extension-linkedin.png" alt="Extension popup saving a LinkedIn post into the Career collection with two tags" width="260" /> | <img src="docs/images/extension-github.png" alt="Extension popup showing the repository's description, language, stars and image" width="260" /> | <img src="docs/images/extension-saved.png" alt="Extension popup confirming Saved to Postshelf" width="260" /> |
| Only what's in the link: the author's handle and a title from the URL. | Other sites get their public preview: description, language, stars and the page's image. | One clear confirmation and a single **View in Library** button. |

On the LinkedIn feed, a profile or a company page, the popup asks the page which posts are on screen (their IDs and positions, nothing else) and lets you pick one. Saving the same post twice is recognised across all of LinkedIn's URL forms.

### 4. The Library: everything, with real previews

Every item shows where it came from. LinkedIn posts keep the title and notes you gave them. Articles, papers, repositories and videos show **their own public preview**: the page's image, a description, a paper's authors, a repository's language and stars, a video's channel and length. Filter by source, collection or tag; sort; switch between grid and list.

<img src="docs/images/library.png" alt="Library grid with source filters, collection and tag filters, and preview images" width="100%" />

### 5. Each item has its own page

Open an item to see its preview, edit its title, move it to a collection, add tags, and write notes that **save as you type**. The page reminds you that Postshelf keeps the link, not a copy: if an author deletes a post, your notes stay.

| GitHub repository | YouTube video |
|:---:|:---:|
| <img src="docs/images/item-github.png" alt="Item page for a GitHub repository with its social image, language and stars" /> | <img src="docs/images/item-youtube.png" alt="Item page for a YouTube video with its thumbnail, channel and duration" /> |

### 6. The Inbox suggests where things belong

Items saved without a collection wait in the **Inbox**. Postshelf suggests a collection and tags from how you've organised similar items (same author, same website, matching words) and always says why, e.g. *"1 post by Karthik S is here"*. File in one click, undo, or mark it done.

<img src="docs/images/inbox.png" alt="Inbox with a suggested collection and the reason for the suggestion" width="100%" />

### 7. Find anything with advanced search

Search titles, notes, descriptions and authors. Operators narrow it down, and each one becomes a removable chip:

`author:"Jane Doe"` · `tag:ai` · `site:arxiv.org` · `in:"Growth ideas"` · `is:favorite` · `has:notes` · `after:2026-01-01` · `"exact phrase"` · `-exclude`

<img src="docs/images/search.png" alt="Search for in:&quot;AI & ML&quot; tag:llm showing chips and three matching items" width="100%" />

### 8. Collections

Group items into collections with a colour, an icon and a description. Pin the ones you use most, so they stay at the top of the sidebar and the Overview. Share a collection read-only, by link or by invitation.

<img src="docs/images/collections.png" alt="Collections page with three collections" width="100%" />

### 9. Workspaces for teams and research groups

Create a **workspace** with its own library and invite people as admin, editor or viewer. Each item has **team notes** everyone sees, **private notes** only you see, and a **discussion**. Your personal library stays private.

<img src="docs/images/workspace-discussion.png" alt="A workspace item with team notes, private notes and a two-message discussion" width="100%" />

### 10. Light, dark, and on your phone

Light, dark or system theme, and a responsive layout with a drawer menu on small screens.

| Dark theme | Phone |
|:---:|:---:|
| <img src="docs/images/library-dark.png" alt="Library in the dark theme" /> | <img src="docs/images/mobile.png" alt="Overview on a phone-sized screen" width="260" /> |

---

## Features

<table>
<tr><td width="50%" valign="top">

**Save**
- Paste a link, press <kbd>N</kbd>, or use the browser extension
- LinkedIn post and article links validated and normalised, with **duplicates found live** (share links and feed links of one post count as one)
- Any website too: tracking parameters removed, short links (bit.ly, lnkd.in, t.co…) resolved safely on the server
- Your title, *why it's worth keeping*, notes, author, collection, tags, favorite

**Organise**
- Collections: colour, icon, description, pin, move items between them
- Tags: create while saving, rename, recolour, delete
- **Smart Inbox** with explained suggestions
- Favorites, archive with undo, custom order, bulk actions

</td><td width="50%" valign="top">

**Find**
- Ranked full-text search with stemming and highlighted matches, including in your notes
- Search operators, removable chips and an Advanced form
- Filter by source (LinkedIn, articles, papers, GitHub, YouTube), collection, tag
- **My Notes:** everything you've written, in one searchable list
- Link previews: images, descriptions, authors, stars, channel and length

**Collaborate and control**
- Share collections read-only by link or invitation
- Workspaces with roles, team notes, private notes and discussions
- Export everything as CSV or JSON; delete your account and all its data
- Light/dark themes, keyboard shortcuts, accessible dialogs and forms

</td></tr>
</table>

---

## Browser extension

A Manifest V3 extension for Chrome and Edge, in [`extension/`](extension).

| How you start it | What it saves |
|---|---|
| **Right-click → Save to Postshelf** on any page | The link you clicked, an image or video's address, a selected URL, the LinkedIn post under the cursor, or the page itself |
| **Toolbar button** or <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>S</kbd> | The page you're on. On LinkedIn feed, profile and company pages, a post you pick from the ones on screen |

It connects with one click: the web app gives it a personal token that you can revoke, and only a hash of that token is stored on the server. It asks only for `activeTab`, `contextMenus`, `sidePanel` and `storage`, plus access to the Postshelf site itself. On LinkedIn it runs one small script that, only when you ask, reports which posts are on screen (their IDs and positions). It doesn't add buttons to LinkedIn, doesn't intercept LinkedIn's own Save, and never reads post text. Full details are in [extension/README.md](extension/README.md).

---

## Privacy by design

| Postshelf does | Postshelf never does |
|---|---|
| Store the link and what you write about it | Scrape or fetch LinkedIn pages, or call LinkedIn's private APIs |
| Suggest a title from the words in the link | Ask for your LinkedIn password or read LinkedIn cookies |
| Fetch the **public** preview of non-LinkedIn links on the server, with SSRF protection | Copy preview images to its servers (they load from the original site, without a referrer) |
| Keep your data isolated per user with Postgres Row-Level Security | Use a service-role key at runtime or expose secrets to the browser |
| Let you export or delete everything | Include ad trackers or third-party analytics |

Because Postshelf keeps the link and not a copy of the post, a post its author deletes can't be opened again, but your title, notes and tags stay.

---

## How it works

```mermaid
flowchart LR
  subgraph Browser
    UI["Next.js web app<br/>(React Server Components)"]
    EXT["Browser extension<br/>(MV3 popup and side panel)"]
  end
  subgraph Server["Next.js server (Vercel)"]
    SA["Server Actions"]
    API["/api/v1 for the extension<br/>(token auth)"]
    PREV["Link previews<br/>(SSRF-safe fetch, never LinkedIn)"]
  end
  DB[("Supabase Postgres<br/>RLS on every table")]
  AUTH["Supabase Auth<br/>(email, Google)"]
  WEB(("Public websites,<br/>GitHub API, YouTube oEmbed"))

  UI --> SA --> DB
  EXT --> API --> DB
  UI --> AUTH
  SA --> PREV
  API --> PREV
  PREV --> WEB
```

- **Every rule lives in the database.** Postgres Row-Level Security decides who can read or change each row, so a bug in the UI can't leak someone else's library. The extension's token is checked inside Postgres functions too.
- **Defence in depth:** nonce-based Content-Security-Policy, rate limits on writes and previews, zod validation of server inputs, and hashed API tokens.
- More detail is in [ARCHITECTURE.md](docs/ARCHITECTURE.md) and the decision log in [DECISIONS.md](docs/DECISIONS.md).

**Tech stack:** Next.js 16 (App Router, Server Actions, TypeScript strict) · React 19 · Tailwind CSS v4 · Supabase (Postgres 17, Auth, RLS) · zod · Vitest + Testing Library · Playwright · GitHub Actions.

---

## Run it locally

**You need:** Node.js 20.9 or newer (22 recommended), Docker Desktop (running), Git.

```powershell
# 1. Start local Supabase (Postgres, Auth, Studio, email catcher). This applies all migrations.
npx supabase start

# 2. Install the web app
cd web
npm install

# 3. Configure: copy the example, then paste the URL and publishable key from `npx supabase status`
copy .env.example .env.local

# 4. Run it
npm run dev
```

Open http://localhost:3000 and create an account. Locally, email confirmation is off, so sign-up logs you straight in. Emails (password reset) are caught by Mailpit at http://127.0.0.1:54324; Supabase Studio is at http://127.0.0.1:54323.

### Try it with the demo library

```powershell
cd web
node scripts/seed-demo.mjs
```

This creates a local-only demo account with 15 items in three collections, an Inbox with suggestions, and a "Research group" workspace with a teammate and a discussion. It refuses to run against anything but a local Supabase. The sign-in details are at the top of [`web/scripts/seed-demo.mjs`](web/scripts/seed-demo.mjs).

### Load the extension

1. Open `chrome://extensions` or `edge://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `extension/` folder.
3. Click the Postshelf icon, then **Connect**, and approve it in the web app.

### Reproduce the screenshots

With the dev server running and the demo seeded:

```powershell
cd web
node scripts/readme-screenshots.mjs
```

It signs in as the demo user, lets older items fetch their previews, captures every page above (and the extension popup, loaded into Edge) into `docs/images/`, then disconnects the extension again.

<details>
<summary><b>Google sign-in locally</b></summary>

Create an OAuth client in Google Cloud with the redirect URI `http://127.0.0.1:54321/auth/v1/callback`. Set `"enabled": true` for `google` in `supabase/config.jsonc`, export `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID` and `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET`, then run `npx supabase stop` and `npx supabase start`.

</details>

<details>
<summary><b>Scripts</b> (run in <code>web/</code>)</summary>

| Command | What it does |
|---|---|
| `npm run dev` | Dev server on :3000 |
| `npm run build` / `npm start` | Production build / serve |
| `npm run typecheck` | Generate route types + `tsc --noEmit` |
| `npm run lint` | ESLint (Next + React Compiler rules) |
| `npm test` | Unit tests |
| `npm run test:integration` | RLS and data-isolation tests against local Supabase (needs `.env.test.local`) |
| `npm run test:e2e` | Playwright end-to-end tests (starts its own dev server on :3100) |
| `npm run test:all` | All of the above |
| `npm run db:types` | Regenerate `src/lib/types/database.ts` from the local database |

</details>

<details>
<summary><b>Testing setup</b></summary>

Integration tests create and delete real users on the **local** stack and need `web/.env.test.local`:

```
SUPABASE_TEST_URL=http://127.0.0.1:54321
SUPABASE_TEST_PUBLISHABLE_KEY=<PUBLISHABLE_KEY from `npx supabase status -o env`>
SUPABASE_TEST_SERVICE_KEY=<SECRET_KEY from `npx supabase status -o env`>   # local only
```

E2E needs the Playwright browser once: `npx playwright install chromium`. On machines where Playwright's bundled Chromium won't start, use the installed Edge:

```powershell
cd web; $env:E2E_EXTENSION_CHANNEL="msedge"; npx playwright test
```

To test a production build: `npm run build`, then `npx next start -p 3100`, then set `$env:E2E_BASE_URL="http://localhost:3100"` and run `npx playwright test`.

</details>

<details>
<summary><b>Database changes</b></summary>

```powershell
npx supabase migration new <name>      # write SQL in supabase/migrations/<timestamp>_<name>.sql
npx supabase migration up              # apply it locally
cd web; npm run db:types               # regenerate TypeScript types
```

Never edit a migration that has been applied to production; add a new one.

</details>

---

## Quality

| Check | Result |
|---|---|
| Unit tests (Vitest) | ✅ 154 passed |
| Integration tests: RLS, tokens, sharing, workspaces, search, previews (real local Supabase) | ✅ 99 passed |
| End-to-end tests (Playwright, including the real extension) | ✅ 18 passed |
| Typecheck, lint, production build, `npm audit` | ✅ clean |

CI runs all of this on every push. The full report is in [TEST_REPORT.md](docs/TEST_REPORT.md).

---

## Deployment

Nothing is deployed yet. The plan is a public launch on a free `vercel.app` address, with Supabase's free plan, nightly encrypted backups through GitHub Actions, and the extension on the Edge Add-ons store (free) and optionally the Chrome Web Store ($5 once).

- [DEPLOYMENT.md](docs/DEPLOYMENT.md): the step-by-step launch guide and checklists
- [STORE_LISTING.md](docs/STORE_LISTING.md): store texts, permission reasons, privacy answers and images
- `node extension/build.mjs --origin https://<app>`: builds the store zip for your address

---

## Project layout

```
web/          Next.js app: pages in src/app, UI in src/components, server code in src/server, shared helpers in src/lib
  scripts/    DB type generation, the local demo seed, README screenshots and store images
  tests/      integration (tests/integration) and E2E (tests/e2e); unit tests sit next to the code
extension/    Chrome / Edge MV3 extension (build.mjs makes the store build)
supabase/     local stack config and SQL migrations
docs/         status, architecture, decisions, test report, log, deployment, UX audit, README images
.github/      CI and the nightly encrypted database backup
```

## Documentation

| Doc | What's in it |
|---|---|
| [PROJECT_STATUS.md](docs/PROJECT_STATUS.md) | What works, what's pending, what needs a decision |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | System design, data model, security model |
| [DECISIONS.md](docs/DECISIONS.md) | Technical decisions and their reasons |
| [TEST_REPORT.md](docs/TEST_REPORT.md) | Latest test results |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Launch guide, backups, launch and security checklists |
| [STORE_LISTING.md](docs/STORE_LISTING.md) | Extension store texts, permissions, privacy answers and images |
| [UX_AUDIT.md](docs/UX_AUDIT.md) | Product UX audit and the fixes made |
| [DEVELOPMENT_LOG.md](docs/DEVELOPMENT_LOG.md) | Session-by-session log |
| [extension/README.md](extension/README.md) | The extension in detail: permissions, connection, behaviour |

## Legal

Postshelf is an independent product and is not affiliated with, endorsed by, or sponsored by LinkedIn Corporation. LinkedIn is a trademark of LinkedIn Corporation.
