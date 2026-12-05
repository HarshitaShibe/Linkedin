// Content script on linkedin.com: "which post did the user just right-click?"
//
// What it does:
// - Remembers the element under the last right-click (nothing else, nothing is read yet).
// - When the user picks "Save to Postshelf", the background asks for that element's post.
//   We walk up from the element and read only the post's public ID (urn:li:activity:…),
//   from an ID attribute on the post card or from the permalink (timestamp link) of the
//   enclosing post card. It never guesses: if it isn't sure, it answers "no post".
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

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || message?.type !== "postshelf:post-at-click") return;
    sendResponse({ url: lastTarget?.isConnected ? findPostUrl(lastTarget) : null });
  });
})();
