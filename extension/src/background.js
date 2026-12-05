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

// Right-click a LinkedIn link (or page) → "Save to Postshelf".
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "save-link",
      title: "Save link to Postshelf",
      contexts: ["link"],
      targetUrlPatterns: ["*://*.linkedin.com/*", "*://linkedin.com/*"],
    });
    chrome.contextMenus.create({
      id: "save-page",
      title: "Save this post to Postshelf",
      contexts: ["page"],
      documentUrlPatterns: ["*://*.linkedin.com/*"],
    });
  });
});

chrome.contextMenus.onClicked.addListener((info) => {
  const url = info.menuItemId === "save-link" ? info.linkUrl : info.pageUrl;
  if (!url) return;
  chrome.windows.create({
    url: chrome.runtime.getURL(`src/popup.html?url=${encodeURIComponent(url)}&window=1`),
    type: "popup",
    width: 400,
    height: 600,
  });
});
