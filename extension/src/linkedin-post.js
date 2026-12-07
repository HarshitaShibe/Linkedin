// Content script on linkedin.com: "which post did the user just right-click?"
//
// What it does:
// - Remembers the element under the last right-click (nothing else, nothing is read yet).
// - When the user picks "Save to Postshelf", the background asks for that element's post.
//   We walk up from the element and read only the post's public ID (urn:li:activity:…),
//   from an ID attribute on the post card or from the permalink (timestamp link) of the
//   enclosing post card. It never guesses: if it isn't sure, it answers "no post".
//
// Also, when you open the Postshelf popup on a LinkedIn page that isn't a single post (the
// feed, a profile, a company page), the popup asks which posts are on screen. We answer with
// the public IDs of the post cards currently in view and where each sits on the screen
// (found the same way as above), so you can pick one. Nothing is read until you open the popup.
//
// What it never does: read post text or any other content, change the page, add
// elements, click anything, or send anything anywhere except back to this extension.
(() => {
  const URN = /urn:li:(activity|ugcPost|share):(\d{6,25})/i;
  const SLUG_URN = /-(activity|ugcPost|share)-(\d{6,25})(?:-|$|\/)/i;
  const ID_ATTRS = ["data-urn", "data-id", "data-activity-urn", "data-entity-urn"];
  const MAX_DEPTH = 30;

  let lastTarget = null;
  document.addEventListener(
    "contextmenu",
    (event) => {
      lastTarget = event.target instanceof Element ? event.target : event.target?.parentElement ?? null;
    },
    { capture: true, passive: true },
  );

  const typeName = (t) => (t.toLowerCase() === "ugcpost" ? "ugcPost" : t.toLowerCase());
  const postUrl = (type, id) => `https://www.linkedin.com/feed/update/urn:li:${typeName(type)}:${id}/`;

  // The post IDs linked from inside an element (permalinks only, not profile/hashtag links).
  function linkedPostIds(el) {
    const ids = new Set();
    for (const a of el.querySelectorAll('a[href*="urn:li:"], a[href*="urn%3Ali%3A" i], a[href*="/posts/"]')) {
      let href = a.getAttribute("href") ?? "";
      try {
        href = decodeURIComponent(href);
      } catch {
        /* keep raw */
      }
      const m = href.match(URN) ?? (href.includes("/posts/") ? href.match(SLUG_URN) : null);
      if (m) ids.add(`${typeName(m[1])}:${m[2]}`);
    }
    return ids;
  }

  const ID_SELECTOR = ID_ATTRS.map((a) => `[${a}*="urn:li:"]`).join(",");
  // Containers that hold many posts: never look for a post at or above these.
  const isFeedLevel = (el) => el === document.body || el.matches('main, [role="main"], [role="feed"]');

  function findPostUrl(start) {
    let depth = 0;
    for (let el = start; el && el !== document.documentElement && depth < MAX_DEPTH; el = el.parentElement, depth++) {
      for (const attr of ID_ATTRS) {
        const m = el.getAttribute(attr)?.match(URN);
        if (m) return postUrl(m[1], m[2]);
      }
      if (isFeedLevel(el)) return null;
      // An element that contains another post's card is wider than one post.
      if (el.querySelector(ID_SELECTOR)) return null;
      // Without an ID attribute, use the permalink of the enclosing post card (an <article> or
      // role="article"). If the card links to more than one post (e.g. it contains a shared
      // post) we can't tell which was meant: give up rather than guess.
      if (!el.matches('article, [role="article"]')) continue;
      const ids = linkedPostIds(el);
      if (ids.size === 1) {
        const [type, id] = [...ids][0].split(":");
        return postUrl(type, id);
      }
      if (ids.size > 1) return null;
    }
    return null;
  }

  // The post ID an element itself carries, or that a post card links to (exactly one), else null.
  function ownPostId(el) {
    for (const attr of ID_ATTRS) {
      const m = el.getAttribute(attr)?.match(URN);
      // A comment's ID embeds its post's (urn:li:comment:(urn:li:activity:…)); that's not a card.
      if (m && !/urn:li:comment:/i.test(el.getAttribute(attr))) return `${typeName(m[1])}:${m[2]}`;
    }
    if (el.matches('article, [role="article"]')) {
      const ids = linkedPostIds(el);
      if (ids.size === 1) return [...ids][0];
    }
    return null;
  }

  const MAX_IN_VIEW = 6;

  /** Post cards in the viewport: [{ url, top, bottom, visible }], top to bottom. Only IDs and positions. */
  function postsInView() {
    if (/^\/(messaging|mynetwork\/invitation)/.test(location.pathname)) return [];
    const vh = window.innerHeight;
    const cards = [];
    for (const el of document.querySelectorAll(`${ID_SELECTOR}, article, [role="article"]`)) {
      const r = el.getBoundingClientRect();
      const visible = Math.min(r.bottom, vh) - Math.max(r.top, 0);
      if (visible < 40 || r.width < 120) continue;
      const id = ownPostId(el);
      if (id) cards.push({ el, id, top: r.top, bottom: r.bottom, visible });
    }
    // One entry per post: the outermost card. A card inside another post's card (a reshare) is part of it.
    const outer = cards.filter((c) => !cards.some((o) => o !== c && o.el.contains(c.el)));
    const byId = new Map();
    for (const c of outer) if (!byId.has(c.id)) byId.set(c.id, c);
    return [...byId.values()]
      .sort((a, b) => b.visible - a.visible)
      .slice(0, MAX_IN_VIEW)
      .sort((a, b) => a.top - b.top)
      .map((c) => {
        const [type, id] = c.id.split(":");
        return { url: postUrl(type, id), top: Math.round(c.top), bottom: Math.round(c.bottom), visible: Math.round(c.visible), viewport: vh };
      });
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id) return;
    if (message?.type === "postshelf:post-at-click") {
      sendResponse({ url: lastTarget?.isConnected ? findPostUrl(lastTarget) : null });
    } else if (message?.type === "postshelf:posts-in-view") {
      sendResponse({ posts: postsInView() });
    }
  });
})();
