// Which URL a right-click "Save to Postshelf" refers to. Pure functions (unit-tested).
//
// Priority, using only what Chrome's contextMenus API reports (linkUrl, srcUrl,
// mediaType, frameUrl, selectionText, pageUrl):
//   1. a link            → its href
//   2. an image          → the image URL
//   3. a video / audio   → its file URL, or the player page it's embedded from
//   4. selected URL text → that URL
//   5. (LinkedIn post detection happens in background.js via linkedin-post.js)
//   6. anything else     → the page URL
// URLs that aren't web addresses (blob:, data:, chrome:, …) are skipped, with a note.

const WEB = /^https?:\/\//i;
const isWeb = (u) => typeof u === "string" && WEB.test(u) && u.length <= 2048;

/** A URL typed or pasted as text ("bit.ly/x", "https://…"), or null. */
export function urlFromSelection(text) {
  const t = (text ?? "").trim();
  if (!t || /\s/.test(t) || t.length > 2048) return null;
  const candidate = /^https?:\/\//i.test(t) ? t : /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/\S*)?$/i.test(t) ? `https://${t}` : null;
  if (!candidate) return null;
  try {
    const u = new URL(candidate);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/**
 * @returns {{ url: string | null, source: "link"|"image"|"video"|"audio"|"player"|"selection"|"page"|"none", note?: string }}
 */
export function pickUrl(info) {
  let note;
  if (isWeb(info.linkUrl)) return { url: info.linkUrl, source: "link" };

  const media = info.mediaType;
  if (media === "image") {
    if (isWeb(info.srcUrl)) return { url: info.srcUrl, source: "image" };
    note = "That image isn't available as a web link.";
  } else if (media === "video" || media === "audio") {
    if (isWeb(info.srcUrl)) return { url: info.srcUrl, source: media };
    // Streaming players use blob: sources. An embedded player's own page (e.g. a YouTube embed) is the next best link.
    if (isWeb(info.frameUrl) && info.frameUrl !== info.pageUrl) return { url: info.frameUrl, source: "player" };
    note = `That ${media} isn't available as a web link.`;
  }

  const fromText = urlFromSelection(info.selectionText);
  if (fromText) return { url: fromText, source: "selection" };

  if (isWeb(info.pageUrl)) return { url: info.pageUrl, source: "page", ...(note ? { note } : {}) };
  return { url: null, source: "none", note: note ?? "Nothing here has a web address to save." };
}

const LINKEDIN_HOST = /^([a-z]{2}\.|www\.|m\.)?linkedin\.com$/i;
const LINKEDIN_POST_PATH = /^\/(posts|feed\/update|pulse|newsletters|events|embed\/feed\/update)\/|urn:li:(activity|ugcPost|share):/i;

export function isLinkedInPage(url) {
  try {
    return LINKEDIN_HOST.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** A LinkedIn URL that isn't a post (profile, hashtag, company, feed…). */
export function isLinkedInNonPost(url) {
  try {
    const u = new URL(url);
    return LINKEDIN_HOST.test(u.hostname) && !LINKEDIN_POST_PATH.test(decodeURIComponent(u.pathname));
  } catch {
    return false;
  }
}

/**
 * Should we ask the LinkedIn page which post was right-clicked? Only on LinkedIn, and only
 * when nothing better was picked: the page itself, media without a usable link, or a link
 * to a non-post LinkedIn page inside the post (e.g. the author's profile).
 */
export function shouldDetectLinkedInPost(info, pick) {
  if (!isLinkedInPage(info.pageUrl)) return false;
  if (pick.source === "page" || pick.source === "none") return true;
  return pick.source === "link" && isLinkedInNonPost(pick.url);
}
