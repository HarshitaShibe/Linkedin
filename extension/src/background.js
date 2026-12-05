import { ALLOWED_ORIGINS, TOKEN_RE } from "./config.js";

// The web app's /extension/connect page sends us a freshly created token.
// Accept it only from an allowed origin, and bind it to that origin.
chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  const origin = sender.origin ?? (sender.url ? new URL(sender.url).origin : null);
  if (
    !origin ||
    !ALLOWED_ORIGINS.includes(origin) ||
    message?.type !== "postshelf:connect" ||
    typeof message.token !== "string" ||
    !TOKEN_RE.test(message.token) ||
    message.apiBase !== origin
  ) {
    sendResponse({ ok: false });
    return;
  }
  chrome.storage.local.set({ token: message.token, apiBase: origin }).then(() => sendResponse({ ok: true }));
  return true; // async response
});

// Right-click a LinkedIn post link (or a post page) → "Save to Postshelf".
// Only the URL of the link that was right-clicked is used. The extension never
// reads or changes LinkedIn's pages (no content scripts).
const LINK_PATTERNS = ["posts/*", "feed/update/*", "embed/feed/update/*", "pulse/*", "newsletters/*", "events/*"]
  .flatMap((p) => [`*://*.linkedin.com/${p}`, `*://linkedin.com/${p}`]);
const PAGE_PATTERNS = ["posts/*", "feed/update/*", "pulse/*"]
  .flatMap((p) => [`*://*.linkedin.com/${p}`, `*://linkedin.com/${p}`]);

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "save-link",
      title: "Save to Postshelf",
      contexts: ["link"],
      targetUrlPatterns: LINK_PATTERNS,
    });
    chrome.contextMenus.create({
      id: "save-page",
      title: "Save this post to Postshelf",
      contexts: ["page"],
      documentUrlPatterns: PAGE_PATTERNS,
    });
  });
});

// Opening the side panel must happen synchronously inside the click handler
// (it needs the user gesture), so the URL is handed over via session storage
// and the panel picks it up on load or, if it's already open, on change.
function saveFromContextMenu(info, tab) {
  const url = info.menuItemId === "save-link" ? info.linkUrl : info.pageUrl;
  if (!url) return;
  chrome.storage.session.set({ pendingUrl: { url, at: Date.now() } });
  const fallback = () =>
    chrome.windows.create({
      url: chrome.runtime.getURL(`src/popup.html?url=${encodeURIComponent(url)}&window=1`),
      type: "popup",
      width: 400,
      height: 640,
    });
  if (!chrome.sidePanel?.open || !tab?.windowId) return fallback();
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(fallback);
}

chrome.contextMenus.onClicked.addListener(saveFromContextMenu);
