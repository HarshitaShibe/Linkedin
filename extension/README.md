# Postshelf browser extension (Chrome / Edge, Manifest V3)

Saves the LinkedIn post you're looking at to your Postshelf library: title, notes, collection and tags.
It stores **the link only**. It never reads the page, your LinkedIn cookies or your LinkedIn account.

## Load it (development)

1. Start the web app (`cd web && npm run dev`, which serves http://localhost:3000) and the local Supabase stack.
2. Open `chrome://extensions` (or `edge://extensions`), switch on **Developer mode**, click **Load unpacked** and choose this `extension/` folder.
3. The extension ID is always `hgmnbcinbnelkpfdpckjbmmckgcflgmh`, because the public key is fixed in `manifest.json`'s `"key"`. The private key was thrown away, since an unpacked build doesn't need it.
4. Click the toolbar icon, then **Connect**. In the web app, approve "Connect the browser extension?". The popup is now connected.

## Use it

- **Right-click a post link → Save to Postshelf** (in the feed, right-click the post's timestamp, e.g. "2h", or any link to a post).
  - Postshelf opens in Chrome's **side panel** with that exact link filled in. Check it or edit it, then click **Continue**.
  - Next comes the save form: title, collection, tags and notes, then **Save post**, then the saved confirmation.
  - Only the link you right-clicked is used. If you right-click another post while the panel is open, the panel switches to that one.
  - You can also open the panel with no link and paste one.
  - On a post's own page, right-clicking the page offers *Save this post to Postshelf*.
- **Toolbar button / Alt+Shift+S** on a LinkedIn post: the popup shows the post URL with a suggested title, plus a collection picker, tags (comma separated, with autocomplete from your tags), notes and **Save post** (Ctrl+Enter also saves).
- **Already saved?** The popup recognises the same post across URL forms (`/posts/…-activity-<id>`, `/feed/update/urn:li:activity:<id>`, and others) and shows "Already saved" with a link to it.
- **Not a post** (a profile page, for example): the popup says so and lets you paste a post URL by hand.
- **Disconnect** in the popup footer forgets the token. Revoking the token in the web app (Settings → Browser extension) also disconnects the extension the next time it makes a request.

## How it connects (security)

- `/extension/connect?ext=<id>` in the web app only works for allow-listed extension IDs (`NEXT_PUBLIC_EXTENSION_IDS`, which defaults to the dev ID above). It creates a personal API token (`psk_…`) and hands it over with `chrome.runtime.sendMessage`.
- The background worker accepts that message only when the sender's origin is in `ALLOWED_ORIGINS` (`src/config.js`) and is the same origin as the `apiBase` the message names. The token is then only ever sent to that origin.
- The token is stored in `chrome.storage.local`. The server keeps only its SHA-256 hash, and you can revoke it at any time.
- Every API call (`/api/v1/me`, `/api/v1/posts/lookup`, `/api/v1/posts`) is authorised in Postgres by the token. It can only read or write the token owner's rows and is rate-limited.

### Permissions

| Permission | Why |
|---|---|
| `activeTab` | Read the **URL** of the current tab, only when you click the button or use the shortcut. |
| `storage` | Keep the token and your last-used collection. |
| `contextMenus` | The "Save to Postshelf" item, shown only on LinkedIn post/article links, and "Save this post to Postshelf" on post pages. |
| `sidePanel` | Show the save flow in Chrome's side panel after a right-click. |
| `host_permissions: http://localhost/*` | Call the web app's API. Replace it with your production origin. |

No content scripts, no `tabs`, no `cookies`, no access to linkedin.com. Postshelf never adds buttons to LinkedIn's pages or touches LinkedIn's own Save. LinkedIn's rules ban extensions that change how its pages look, so the right-click menu is the way in. The right-clicked URL goes from the background worker to the panel through `chrome.storage.session` (memory only) and is deleted as soon as the panel reads it.

## Before publishing

1. Add your production origin (e.g. `https://app.example.com`) to `ALLOWED_ORIGINS` and `DEFAULT_APP_ORIGIN` in `src/config.js`, and to `host_permissions` and `externally_connectable.matches` in `manifest.json`. Remove the localhost entries from the store build.
2. The Chrome Web Store assigns its own ID. Add it to `NEXT_PUBLIC_EXTENSION_IDS` in the web app (comma separated), and remove `"key"` from the manifest you upload.
3. Bump `version` and zip the folder (excluding this README if you like).

## Tests

`web/tests/e2e/extension.spec.ts` loads this folder into a real browser and runs: connect → save with collection and tags → duplicate via another URL form → non-post page → side panel (side panel API present and the manifest path accepted, URL handed over while open and before load, edit → Continue → save) → both posts in the library → revoke → reconnect prompt. The actual right-click menu can't be driven by Playwright, so check it by hand after changes.

```
cd web
npx playwright test extension                               # bundled Chromium (CI / most machines)
$env:E2E_EXTENSION_CHANNEL="msedge"; npx playwright test extension   # use installed Edge instead
```
