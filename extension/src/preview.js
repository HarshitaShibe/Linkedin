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
