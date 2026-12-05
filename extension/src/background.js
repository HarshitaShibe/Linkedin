import { ALLOWED_ORIGINS, TOKEN_RE } from "./config.js";
import { pickUrl, shouldDetectLinkedInPost } from "./capture.js";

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

// Right-click → "Save to Postshelf", anywhere on any web page. The best URL for what
// was clicked is picked in capture.js (link → image → video → selected URL → page).
// On LinkedIn, if that's only the feed/page (or a profile link inside a post), we ask
// linkedin-post.js which post was right-clicked. The URL is then checked and resolved
// by the web app.
const WEB_PAGES = ["http://*/*", "https://*/*"];
const DETECT_TIMEOUT_MS = 1500;

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "save",
      title: "Save to Postshelf",
      contexts: ["all"],
      documentUrlPatterns: WEB_PAGES,
    });
  });
});

function handOver(pending) {
  return chrome.storage.session.set({ pendingUrl: { ...pending, at: Date.now() } });
}

/** Ask the LinkedIn tab which post was right-clicked; null if unknown or no answer in time. */
async function detectLinkedInPost(tabId, frameId) {
  try {
    const answer = await Promise.race([
      chrome.tabs.sendMessage(tabId, { type: "postshelf:post-at-click" }, { frameId: frameId ?? 0 }),
      new Promise((resolve) => setTimeout(() => resolve(null), DETECT_TIMEOUT_MS)),
    ]);
    const url = answer?.url;
    return typeof url === "string" && /^https:\/\/www\.linkedin\.com\/feed\/update\/urn:li:(activity|ugcPost|share):\d+\/$/.test(url) ? url : null;
  } catch {
    return null; // e.g. the tab was open before the extension was installed: no content script yet
  }
}

// Opening the side panel must happen synchronously inside the click handler (it needs
// the user gesture), so the URL is handed over via session storage and the panel picks
// it up on load or, if it's already open, on change.
function saveFromContextMenu(info, tab) {
  const pick = pickUrl(info);
  const detect = tab?.id >= 0 && shouldDetectLinkedInPost(info, pick);
  handOver(detect ? { ...pick, detecting: true } : pick);

  if (detect) {
    detectLinkedInPost(tab.id, info.frameId).then((postUrl) =>
      handOver(postUrl ? { url: postUrl, source: "linkedin-post" } : pick),
    );
  }

  const fallback = () =>
    chrome.windows.create({
      url: chrome.runtime.getURL(`src/popup.html?panel=1&window=1`),
      type: "popup",
      width: 400,
      height: 640,
    });
  if (!chrome.sidePanel?.open || !tab?.windowId) return fallback();
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(fallback);
}

chrome.contextMenus.onClicked.addListener(saveFromContextMenu);
