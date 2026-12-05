import { ALLOWED_ORIGINS, TOKEN_RE } from "./config.js";
import { urlFromClick } from "./capture.js";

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

// Right-click → "Save to Postshelf", on any website:
//   a link       → that link's URL (info.linkUrl)
//   selected text → the selection, if it is a URL; otherwise the page URL
//   the page      → the page URL
// Only the chosen URL is used. The extension never reads or changes the pages
// themselves (no content scripts); the URL is checked and resolved by the web app.
const WEB_PAGES = ["http://*/*", "https://*/*"];

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "save",
      title: "Save to Postshelf",
      contexts: ["link", "selection", "page"],
      documentUrlPatterns: WEB_PAGES,
    });
  });
});

// Opening the side panel must happen synchronously inside the click handler
// (it needs the user gesture), so the URL is handed over via session storage
// and the panel picks it up on load or, if it's already open, on change.
function saveFromContextMenu(info, tab) {
  const url = urlFromClick(info);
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
