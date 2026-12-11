# Postshelf browser extension (Chrome / Edge, Manifest V3)

Saves the LinkedIn post you're looking at to your Postshelf library: title, notes, collection and tags.
It stores **the link and what you write**. It never reads page content, your LinkedIn cookies or your LinkedIn account.

## Load it (development)

1. Start the web app (`cd web && npm run dev`, which serves http://localhost:3000) and the local Supabase stack.
2. Open `chrome://extensions` (or `edge://extensions`), switch on **Developer mode**, click **Load unpacked** and choose this `extension/` folder.
3. The extension ID is always `hgmnbcinbnelkpfdpckjbmmckgcflgmh`, because the public key is fixed in `manifest.json`'s `"key"`. The private key was thrown away, since an unpacked build doesn't need it.
4. Click the toolbar icon, then **Connect**. In the web app, approve "Connect the browser extension?". The popup is now connected.

## Use it

- **Right-click anywhere on any web page → Save to Postshelf.** The best URL for what you clicked is used:
  1. a **link** → its address
  2. an **image** → the image's address
  3. a **video/audio** → its file address. Streaming players (LinkedIn, YouTube) have no file address, so the embedded player's page is used if there is one; otherwise the next step applies. YouTube embeds become the normal watch link.
  4. **selected text** that is a URL (e.g. `bit.ly/abc` in a post) → that URL
  5. on **LinkedIn, inside a post** (text, author name, comments…) → that post's own link. If it can't be identified for certain, it falls back to step 6 rather than guess.
  6. anything else → the **page** address
  - The side panel opens right away. On LinkedIn it may briefly show "Finding the post you right-clicked…", then the URL appears with a note on where it came from ("The image you right-clicked.", "The LinkedIn post you right-clicked." …). Check or edit it, then click **Continue**.
  - The web app then checks the link:
    - Short links (bit.ly, lnkd.in, t.co…) are resolved to their destination, shown as "Short link … leads here".
    - Tracking parameters are removed and listed.
    - Unsupported links are explained.
  - Next: the save form (title, collection, tags, notes) → **Save post** → saved confirmation. If a short link can't be resolved, you can still save it, with a warning.
  - If nothing you clicked has a web address (e.g. a browser page), the panel says so and lets you paste one.
- **Toolbar button / Alt+Shift+S** on any page: the popup opens with a preview card. For LinkedIn it shows the kind of link (post, article…) and the author handle from the link. For other sites it shows the site, the page title and a plain icon for the kind of link (website, paper, GitHub, YouTube), then the link's public preview from the web app when there is one (D-037): description, image, and for GitHub the language and stars, for YouTube the channel and duration, for papers the authors and venue. LinkedIn posts never get text or thumbnails: that would mean reading post content. Below the card: an editable title (the page title or one suggested from the link), a collection picker with a "+" to create a new collection inline (Enter creates, Escape cancels; a name you already have is reused), tag chips (Enter or comma adds, Backspace removes the last, duplicates are skipped, your existing tags autocomplete), a collapsed "Add a note", and **Save to Postshelf** (Ctrl+Enter also saves). It shows Saving…, then **Saved to Postshelf** with the title, a small source label (LinkedIn, Website, GitHub…) and one **View in Library** button; **Already in your library** if it was there; or the error, with nothing saved.
- **Already saved?** The popup recognises the same post across URL forms (`/posts/…-activity-<id>`, `/feed/update/urn:li:activity:<id>`, and others) and shows "Already saved" with a link to it.
- **On a LinkedIn page that isn't one post** (the feed, a profile, a company page): the popup says what kind of page it is and asks the page which posts are on screen (IDs and positions only). One post on screen goes straight to the save form; several are listed ("Post 2 · Middle of your screen", the middle one preselected). With none in view it explains how to save one (scroll it into view, or right-click it) and lets you paste a post link. Messages are never asked about. A tab opened before Postshelf was installed can't answer; the popup says to reload it.
- **A link that can't be saved** (a private address, for example): the popup says why and lets you paste another.
- **Disconnect** is in the footer's ••• menu and forgets the token. Revoking the token in the web app (Settings → Browser extension) also disconnects the extension the next time it makes a request; the popup then says the connection has ended and offers Connect.

## How it connects (security)

- `/extension/connect?ext=<id>` in the web app only works for allow-listed extension IDs (`NEXT_PUBLIC_EXTENSION_IDS`, which defaults to the dev ID above). It creates a personal API token (`psk_…`) and hands it over with `chrome.runtime.sendMessage`.
- The background worker accepts that message only when the sender's origin is in `ALLOWED_ORIGINS` (`src/config.js`) and is the same origin as the `apiBase` the message names. The token is then only ever sent to that origin.
- The token is stored in `chrome.storage.local`. The server keeps only its SHA-256 hash, and you can revoke it at any time.
- Every API call (`/api/v1/me`, `/api/v1/posts/lookup`, `/api/v1/posts/preview`, `/api/v1/posts`, `/api/v1/collections`) is authorised in Postgres by the token. It can only read or write the token owner's rows and is rate-limited.

### Permissions

| Permission | Why |
|---|---|
| `activeTab` | Read the **URL and title** of the current tab, only when you click the button or use the shortcut. The title fills the preview and the suggested title; it's never used on LinkedIn, whose tab titles contain post text. The preview's icon is a plain glyph for the source (website, paper, GitHub, YouTube, LinkedIn), not the site's favicon. |
| `storage` | Keep the token and your last-used collection. |
| `contextMenus` | The "Save to Postshelf" right-click item, everywhere on http(s) pages. |
| `sidePanel` | Show the save flow in Chrome's side panel after a right-click. |
| content script on `https://*.linkedin.com/*` | Find which post was right-clicked (see below). |
| `host_permissions: http://localhost/*` | Call the web app's API. Replace it with your production origin. |

**One small content script, on linkedin.com only** (`src/linkedin-post.js`), so that a right-click anywhere inside a post can save *that* post. It:
- remembers which element was right-clicked, and nothing else, until you choose Save to Postshelf;
- then reads only that post's public ID, from the post card's ID attribute or its permalink (timestamp) link, and answers the extension;
- when you open the popup on a LinkedIn page that isn't one post, lists the IDs of the post cards in view and where each sits on screen, found the same way (nothing on messaging pages);
- never reads post text, never changes or adds anything on the page, never clicks, and sends nothing anywhere except back to the extension.

Because of this script, Chrome shows the extension as able to "read and change your data on linkedin.com". There is no `tabs` or `cookies` permission and no web-accessible resources. Postshelf never adds buttons to LinkedIn's pages or touches LinkedIn's own Save. The right-clicked URL goes from the background worker to the panel through `chrome.storage.session` (memory only) and is deleted as soon as the panel reads it.

## Before publishing

Don't edit `manifest.json` or `src/config.js` by hand for a release. Build the store version instead:

```powershell
node extension/build.mjs --origin https://<your-app>.vercel.app
```

It writes `extension/dist/postshelf-<version>/` and a `.zip` for the stores:
- only your origin is allowed, so localhost is gone from the manifest and the config;
- the dev `key` is removed, so each store assigns its own ID;
- it fails if any file still mentions a local address.

Add `--keep-key` to try the build unpacked under the dev ID first. Bump `version` in `manifest.json` for every store update. After approval, put each store's ID in `NEXT_PUBLIC_EXTENSION_IDS` in the web app (comma-separated). Store texts, permission reasons and images are in [docs/STORE_LISTING.md](../docs/STORE_LISTING.md).

## Tests

`web/tests/e2e/extension.spec.ts` loads this folder into a real browser and runs: connect → save with collection and tags → duplicate via another URL form → non-post page → side panel (side panel API present and the manifest path accepted, URL handed over while open and before load, edit → Continue → save) → both posts in the library → revoke → reconnect prompt. The actual right-click menu can't be driven by Playwright, so check it by hand after changes.

```
cd web
npx playwright test extension                               # bundled Chromium (CI / most machines)
$env:E2E_EXTENSION_CHANNEL="msedge"; npx playwright test extension   # use installed Edge instead
```
