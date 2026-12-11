# Store listing: Edge Add-ons and Chrome Web Store

Ready-to-paste texts for submitting the extension. Replace **`<app>`** with your Vercel address (for example `postshelf.vercel.app`). Build the upload with `node extension/build.mjs --origin https://<app>` (see [DEPLOYMENT.md › 5](DEPLOYMENT.md#5-the-extension-in-the-stores)).

## Basics

| Field | Value |
|---|---|
| Name | Postshelf — Save posts and links |
| Short name | Postshelf |
| Category | Productivity (Chrome: *Productivity → Tools*; Edge: *Productivity*) |
| Language | English |
| Website / support URL | `https://<app>` |
| Privacy policy URL | `https://<app>/privacy` |
| Support / contact email | harshitashibe@gmail.com |
| Price | Free |

## Short description (Chrome: up to 132 characters)

> Right-click any link to save it to your Postshelf library with a title, notes, tags and collection. Built for LinkedIn posts. Stores the link only.

## Full description

> **Never lose an idea worth keeping.**
>
> Postshelf is a personal library for the LinkedIn posts, articles, research papers, GitHub repositories and YouTube videos worth coming back to. This extension saves them in one click.
>
> **Save**
> • Right-click any link, a LinkedIn post, or the page you're on → Save to Postshelf
> • Or click the toolbar button (Alt+Shift+S)
> • Give it a title that makes sense to you, pick a collection, add tags and a note
> • Already saved? Postshelf recognises it, even from a different link to the same post
>
> **See what you're saving**
> Articles, papers, repositories and videos show their public preview: description, image, authors, stars, channel and length. LinkedIn posts show only what's in the link itself.
>
> **Find it again**
> Everything goes to your Postshelf library on the web, with collections, tags, notes, an Inbox that suggests where things belong, and search that understands author:, tag:, site: and more.
>
> **Private by design**
> • Postshelf stores the link and what you write, never a copy of the post
> • It never reads LinkedIn post text, your LinkedIn cookies or your LinkedIn account
> • It doesn't add buttons to LinkedIn or change how LinkedIn works
> • It talks only to your Postshelf library, using a connection you can revoke at any time
>
> You need a free Postshelf account at `https://<app>`.
>
> Postshelf is an independent product and is not affiliated with, endorsed by, or sponsored by LinkedIn Corporation.

## Images

All are in [`docs/images/store/`](images/store) (made by `web/scripts/store-images.mjs`):

| File | Size | Use |
|---|---|---|
| `2-extension.png` | 1280×800 | Screenshot 1: the popup's three states |
| `1-library.png` | 1280×800 | Screenshot 2: the library with previews |
| `3-item.png` | 1280×800 | Screenshot 3: an item page |
| `4-search.png` | 1280×800 | Screenshot 4: advanced search |
| `promo-small.png` | 440×280 | Chrome's small promo tile (required); Edge's optional tile |
| `extension/icons/icon-128.png` | 128×128 | Store icon |

## Single purpose (Chrome)

> Save the web page or link the user chooses, with the user's own title, notes, tags and collection, to their Postshelf library.

## Permission justifications

| Permission | Why it's needed |
|---|---|
| `activeTab` | When you click the toolbar button, read the current tab's address and title so they can be saved. Nothing is read until you click. |
| `contextMenus` | Adds "Save to Postshelf" to the right-click menu. |
| `sidePanel` | Shows the save form beside the page after a right-click, so you can finish saving without leaving it. |
| `storage` | Keeps the connection to your Postshelf library (a revocable token) on this device. |
| Host permission `https://<app>/*` | Sends what you save to your Postshelf library. It's the only server the extension talks to. |
| Content script on `https://*.linkedin.com/*` | Finds the ID of the LinkedIn post you right-click, or of the posts on screen when you open the extension on the feed, so the right post's link is saved. It reads post IDs and positions only, never post text, and only when you ask. It adds nothing to the page. |
| Remote code | **No.** All code is in the package. |

## Privacy practices (Chrome "Privacy" tab, Edge "Properties")

Data the extension handles, and why:

| Chrome category | Collected? | What and why |
|---|---|---|
| Personally identifiable information | Yes | Your account email, shown in the popup so you know which library you're saving to. |
| Authentication information | Yes | The Postshelf connection token, kept on your device and sent only to `https://<app>`. |
| Web history | Yes | Only the addresses of pages and links **you choose to save**. |
| Website content | Yes | The tab's title, used to suggest a title. It's saved only if you save the item. |
| Health, financial, personal communications, location, user activity | No | |

Certify all three:
- [x] I do not sell or transfer user data to third parties, outside of the approved use cases.
- [x] I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- [x] I do not use or transfer user data to determine creditworthiness or for lending purposes.

## Notes for the reviewer

> To test, create a free account at `https://<app>/signup`, then click the extension's toolbar button → Connect → approve. Right-click any link → Save to Postshelf, or open the popup on any page. On LinkedIn, the extension only identifies post IDs; it never reads post content. No test credentials are needed.
