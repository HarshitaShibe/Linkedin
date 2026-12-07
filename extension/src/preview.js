// Pure helpers for the popup's preview card and tag input (unit-tested in web/src/lib/extension-preview.test.ts).
//
// What the preview may show, and where it comes from:
//   - the cleaned link, host, LinkedIn kind, author handle and suggested title: from the web app's lookup;
//   - the page title and favicon: from the browser's tab info (activeTab), only when the link
//     being saved is the page open in that tab, and never for LinkedIn (its tab titles contain
//     post text, which Postshelf doesn't collect).
// Nothing is read from page content, so there is no post snippet or thumbnail.

/** @typedef {{ url?: string, title?: string, favIconUrl?: string }} TabMeta */

const MAX_TITLE = 200;

/** Same page? Ignores the fragment and a trailing slash. */
export function samePage(a, b) {
  try {
    const x = new URL(a);
    const y = new URL(b);
    x.hash = "";
    y.hash = "";
    const strip = (u) => u.toString().replace(/\/$/, "");
    return strip(x) === strip(y);
  } catch {
    return false;
  }
}

/** A tab title worth suggesting: not empty, not just the address, without a trailing " | Site" or " - Site" when that's the host. */
export function cleanTabTitle(title, host) {
  let t = (title ?? "").replace(/\s+/g, " ").trim();
  if (!t || /^https?:\/\//i.test(t) || t.toLowerCase() === (host ?? "").toLowerCase()) return null;
  const site = (host ?? "").replace(/^www\./, "").split(".")[0];
  const parts = t.split(/\s+[|–—-]\s+/);
  if (parts.length > 1 && site && parts[parts.length - 1].toLowerCase().replace(/\s+/g, "").includes(site.toLowerCase())) {
    t = parts.slice(0, -1).join(" - ").trim() || t;
  }
  return t.slice(0, MAX_TITLE);
}

const isLinkedIn = (lookup) => Boolean(lookup?.isLinkedIn);

/** Only use the tab when it shows the very link being saved, and it isn't LinkedIn. */
export function usableTab(lookup, tab) {
  if (!tab?.url || isLinkedIn(lookup)) return null;
  return samePage(tab.url, lookup.url) || (lookup.originalUrl && samePage(tab.url, lookup.originalUrl)) ? tab : null;
}

const KIND_LABELS = { post: "LinkedIn post", article: "LinkedIn article", newsletter: "LinkedIn newsletter", event: "LinkedIn event" };

/**
 * @returns {{ source: string, title: string, titleIsFallback: boolean, suggestedTitle: string, icon: { type: "linkedin" } | { type: "favicon", src: string } | { type: "monogram", letter: string } }}
 */
export function buildPreview(lookup, tab) {
  const host = (lookup.host ?? "").replace(/^www\./, "");
  const usable = usableTab(lookup, tab);
  const tabTitle = usable ? cleanTabTitle(usable.title, host) : null;
  const suggestedTitle = (tabTitle ?? lookup.suggestedTitle ?? "").trim().slice(0, MAX_TITLE);

  let source = host;
  if (isLinkedIn(lookup)) {
    source = KIND_LABELS[lookup.kind] ?? "LinkedIn";
    if (lookup.author) source += ` · ${lookup.author}`;
  }

  let icon;
  if (isLinkedIn(lookup)) icon = { type: "linkedin" };
  else if (usable?.favIconUrl && /^(https:|data:image\/)/i.test(usable.favIconUrl)) icon = { type: "favicon", src: usable.favIconUrl };
  else icon = { type: "monogram", letter: (host.match(/[a-z0-9]/i)?.[0] ?? "?").toUpperCase() };

  return {
    source,
    title: suggestedTitle || host || lookup.url,
    titleIsFallback: !suggestedTitle,
    suggestedTitle,
    titleFromTab: Boolean(tabTitle),
    icon,
  };
}

/** "#AI " → "AI"; empty → null. Tags are at most 40 characters. */
export function normalizeTag(raw) {
  const t = (raw ?? "").trim().replace(/^#+/, "").trim().slice(0, 40);
  return t || null;
}

/** Add comma-separated tags to a list, skipping duplicates (case-insensitive); at most 20. */
export function addTags(current, input, max = 20) {
  const next = [...current];
  for (const piece of (input ?? "").split(",")) {
    const tag = normalizeTag(piece);
    if (!tag || next.length >= max) continue;
    if (!next.some((t) => t.toLowerCase() === tag.toLowerCase())) next.push(tag);
  }
  return next;
}

// ---------------------------------------------------------------------------
// LinkedIn pages that aren't a single post (feed, profile, company page…)

/** What kind of LinkedIn page a URL is, from its path alone. */
export function linkedInPageKind(url) {
  let path;
  try {
    path = new URL(url).pathname;
  } catch {
    return "page";
  }
  if (/^\/feed\/hashtag\//.test(path)) return "hashtag";
  if (/^\/(feed\/?)?$/.test(path)) return "feed";
  if (/^\/in\//.test(path)) return "profile";
  if (/^\/(company|showcase|school)\//.test(path)) return "company";
  if (/^\/groups\//.test(path)) return "group";
  if (/^\/search\//.test(path)) return "search";
  if (/^\/jobs\//.test(path)) return "jobs";
  if (/^\/messaging\//.test(path)) return "messaging";
  return "page";
}

export const LINKEDIN_PAGE_HEADINGS = {
  feed: "This is your feed, not a single post",
  profile: "This is a profile, not a single post",
  company: "This is a company page, not a single post",
  group: "This is a group, not a single post",
  hashtag: "This is a hashtag feed, not a single post",
  search: "These are search results, not a single post",
  jobs: "This is a job page, not a post",
  messaging: "Messages aren't saved",
  page: "This LinkedIn page isn't a single post",
};

/** Can this kind of page show posts the popup may offer? (Never messages.) */
export const mayShowPosts = (kind) => kind !== "messaging" && kind !== "jobs";

/**
 * Where a post card sits on screen, in words: "Middle of your screen", "Top of your screen",
 * "Lower on your screen", plus "partly visible" when most of it is off screen.
 * @param {{ top: number, bottom: number, visible: number, viewport: number }} post
 */
export function describePosition(post) {
  const vh = post.viewport || 1;
  const top = Math.max(post.top, 0);
  const bottom = Math.min(post.bottom, vh);
  const centre = (top + bottom) / 2 / vh;
  const where = centre < 0.36 ? "Top of your screen" : centre <= 0.64 ? "Middle of your screen" : "Lower on your screen";
  const height = Math.max(post.bottom - post.top, 1);
  return post.visible / height < 0.5 ? `${where}, partly visible` : where;
}

/** The post you're most likely looking at: the one across the middle of the screen, else the most visible. */
export function mainPostIndex(posts) {
  if (!posts.length) return -1;
  const mid = posts.findIndex((p) => p.top <= p.viewport / 2 && p.bottom >= p.viewport / 2);
  if (mid >= 0) return mid;
  let best = 0;
  posts.forEach((p, i) => (p.visible > posts[best].visible ? (best = i) : null));
  return best;
}

const SAVED_LABELS = { linkedin: "LinkedIn", paper: "Paper", github: "GitHub", youtube: "YouTube", article: "Website" };

/** The small source label on the "Saved" screen: the preview's type when known, else the link's source. */
export function savedLabel(lookup, previewLabel) {
  if (lookup?.isLinkedIn) return "LinkedIn";
  if (previewLabel) return previewLabel;
  return SAVED_LABELS[lookup?.source] ?? "Website";
}
