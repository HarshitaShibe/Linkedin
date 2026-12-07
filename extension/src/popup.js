import { ApiError, api } from "./api.js";
import { DEFAULT_APP_ORIGIN } from "./config.js";
import {
  addTags,
  buildPreview,
  describePosition,
  LINKEDIN_PAGE_HEADINGS,
  linkedInPageKind,
  mainPostIndex,
  mayShowPosts,
  savedLabel,
} from "./preview.js";
import { isLinkedInNonPost } from "./capture.js";

const view = document.getElementById("view");
const footer = document.getElementById("footer");
const params = new URLSearchParams(location.search);
// Opened as the side panel (context menu) rather than the toolbar popup.
const isPanel = params.get("panel") === "1";
if (params.get("window") || isPanel) document.body.classList.add("window");

function render(templateId, fill) {
  const node = document.getElementById(templateId).content.cloneNode(true);
  fill?.(node);
  view.replaceChildren(node);
}

const slot = (root, name) => root.querySelector(`[data-slot="${name}"]`);

async function getSession() {
  const { token, apiBase } = await chrome.storage.local.get(["token", "apiBase"]);
  return token && apiBase ? { token, apiBase } : null;
}

function showConnect(reason) {
  footer.hidden = true;
  document.getElementById("open-library").hidden = true;
  render("tpl-connect", (n) => {
    if (reason) slot(n, "reason").textContent = reason;
    n.querySelector('[data-action="connect"]').addEventListener("click", () => {
      chrome.tabs.create({ url: `${DEFAULT_APP_ORIGIN}/extension/connect?ext=${chrome.runtime.id}` });
      window.close();
    });
  });
}

function showError(message, retry) {
  render("tpl-error", (n) => {
    slot(n, "message").textContent = message;
    n.querySelector('[data-action="retry"]').addEventListener("click", retry);
  });
}

/**
 * The link to save in the toolbar popup, plus the tab's title and favicon (activeTab) for the
 * preview, and its id (to ask a LinkedIn page which posts are on screen). `?tab=` names the tab
 * explicitly (used when the popup is opened as a page).
 */
async function currentTab() {
  if (params.get("url")) return { url: params.get("url"), tab: null, tabId: Number(params.get("tab")) || null };
  const named = Number(params.get("tab"));
  const tab = named ? await chrome.tabs.get(named).catch(() => null) : (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  return { url: tab?.url ?? "", tab: tab ? { url: tab.url, title: tab.title, favIconUrl: tab.favIconUrl } : null, tabId: tab?.id ?? null };
}

/**
 * Ask the LinkedIn tab which post cards are on screen (linkedin-post.js answers with their
 * public IDs and positions only). null when the page can't answer, e.g. it was open before
 * Postshelf was installed.
 */
async function postsOnScreen(tabId) {
  if (!tabId) return null;
  try {
    const res = await chrome.tabs.sendMessage(tabId, { type: "postshelf:posts-in-view" });
    return Array.isArray(res?.posts) ? res.posts : null;
  } catch {
    return null;
  }
}

/** A LinkedIn page that isn't one post: offer the posts on screen, or a pasted link. */
async function showLinkedInPage(session, url, tabId) {
  const kind = linkedInPageKind(url);
  const posts = mayShowPosts(kind) ? await postsOnScreen(tabId) : [];
  // One post on screen: that's the one. Go straight to saving it.
  if (posts?.length === 1) return start(session, posts[0].url, null, { origin: "The post on your screen." });

  render("tpl-linkedin-page", (n) => {
    slot(n, "heading").textContent = LINKEDIN_PAGE_HEADINGS[kind];
    const reason = slot(n, "reason");
    if (kind === "messaging") reason.textContent = "Postshelf never reads your messages. Open the post you want, or paste its link.";
    else if (kind === "jobs") reason.textContent = "Postshelf saves posts. To keep a job, open a post about it, or paste a post link.";
    else if (posts?.length) reason.textContent = "Choose a post on your screen to save it.";
    else if (posts === null && tabId) reason.textContent = "Reload this tab so Postshelf can see the posts on it, or right-click a post and choose Save to Postshelf.";
    else reason.textContent = "Scroll a post into view and open Postshelf again, or right-click a post and choose Save to Postshelf.";

    if (posts?.length) {
      const list = slot(n, "choices");
      const main = mainPostIndex(posts);
      posts.forEach((post, i) => {
        const li = document.createElement("li");
        const button = Object.assign(document.createElement("button"), { type: "button", className: i === main ? "choice main" : "choice" });
        const thumb = Object.assign(document.createElement("span"), { className: "thumb linkedin", textContent: "in" });
        thumb.setAttribute("aria-hidden", "true");
        const text = Object.assign(document.createElement("span"), { className: "choice-text" });
        text.append(
          Object.assign(document.createElement("span"), { className: "choice-title", textContent: `Post ${i + 1}` }),
          Object.assign(document.createElement("span"), { className: "choice-sub", textContent: describePosition(post) }),
        );
        button.append(thumb, text);
        button.insertAdjacentHTML("beforeend", '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>');
        button.addEventListener("click", () => start(session, post.url, null, { origin: `${describePosition(post).split(",")[0]}: the post you chose.` }));
        li.append(button);
        list.append(li);
      });
      slot(n, "choices-wrap").hidden = false;
      queueMicrotask(() => list.querySelectorAll("button")[main]?.focus());
    }
    const input = n.querySelector("#manual-url");
    const go = () => input.value.trim() && start(session, input.value.trim());
    n.querySelector('[data-action="check"]').addEventListener("click", go);
    input.addEventListener("keydown", (e) => e.key === "Enter" && go());
    if (!posts?.length) queueMicrotask(() => input.focus());
  });
}

function showNotPost(session, reason) {
  render("tpl-not-post", (n) => {
    slot(n, "reason").textContent = reason;
    const input = n.querySelector("#manual-url");
    const go = () => input.value.trim() && start(session, input.value.trim());
    n.querySelector('[data-action="check"]').addEventListener("click", go);
    input.addEventListener("keydown", (e) => e.key === "Enter" && go());
    queueMicrotask(() => input.focus());
  });
}

// Collection colours, as in the web app (lib/colors.ts).
const COLOR_HEX = {
  slate: "#64748b", red: "#ef4444", orange: "#f97316", amber: "#f59e0b", green: "#22c55e",
  teal: "#14b8a6", blue: "#3b82f6", indigo: "#6366f1", violet: "#8b5cf6", pink: "#ec4899",
};
const ICON_X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>';

function fillPreview(n, lookup, tab) {
  const preview = buildPreview(lookup, tab);
  slot(n, "source").textContent = preview.source;
  const title = slot(n, "preview-title");
  title.textContent = preview.title;
  title.classList.toggle("fallback", preview.titleIsFallback);
  slot(n, "url").textContent = lookup.url;
  slot(n, "url").title = lookup.url;

  const thumb = slot(n, "thumb");
  const monogram = () => {
    thumb.replaceChildren();
    thumb.className = "thumb";
    thumb.textContent = (lookup.host ?? "?").replace(/^www\./, "").charAt(0).toUpperCase() || "?";
  };
  if (preview.icon.type === "linkedin") {
    thumb.classList.add("linkedin");
    thumb.textContent = "in";
  } else if (preview.icon.type === "favicon") {
    const img = document.createElement("img");
    img.alt = "";
    img.referrerPolicy = "no-referrer";
    img.addEventListener("error", monogram, { once: true });
    img.src = preview.icon.src;
    thumb.append(img);
  } else {
    thumb.textContent = preview.icon.letter;
  }
  return preview;
}

// Colours given to collections made here, in turn, skipping slate (the default for "no colour picked").
const NEW_COLLECTION_COLORS = ["blue", "green", "amber", "violet", "pink", "teal", "orange", "indigo", "red"];

/** Collection picker, plus creating a collection inline (POST /api/v1/collections). */
function setupCollection(session, form, n, collections) {
  const mark = slot(n, "collection-mark");
  const addOption = (c) => {
    const opt = document.createElement("option");
    opt.value = c.id;
    opt.textContent = c.name;
    form.collection.append(opt);
  };
  collections.forEach(addOption);
  const paint = () => {
    const c = collections.find((x) => x.id === form.collection.value);
    mark.replaceChildren();
    if (!c) return mark.append(Object.assign(document.createElement("span"), { className: "ring" }));
    if (c.icon) return (mark.textContent = c.icon);
    const dot = Object.assign(document.createElement("span"), { className: "dot" });
    dot.style.background = COLOR_HEX[c.color] ?? COLOR_HEX.slate;
    mark.append(dot);
  };
  form.collection.addEventListener("change", paint);
  paint();
  chrome.storage.local.get("lastCollectionId").then(({ lastCollectionId }) => {
    if (lastCollectionId && collections.some((c) => c.id === lastCollectionId)) {
      form.collection.value = lastCollectionId;
      paint();
    }
  });

  const toggle = n.querySelector('[data-action="new-collection"]');
  const panel = n.querySelector("#new-collection");
  const input = n.querySelector("#new-collection-name");
  const create = n.querySelector('[data-action="create-collection"]');
  const createLabel = slot(n, "create-label");
  const errorEl = slot(n, "collection-error");
  const open = (on) => {
    panel.hidden = !on;
    toggle.setAttribute("aria-expanded", String(on));
    errorEl.hidden = true;
    if (on) input.focus();
    else {
      input.value = "";
      toggle.focus();
    }
  };
  const busy = (on) => {
    create.disabled = on;
    input.disabled = on;
    create.setAttribute("aria-busy", String(on));
    createLabel.textContent = on ? "Creating…" : "Create";
  };
  const fail = (message) => {
    errorEl.textContent = message;
    errorEl.hidden = false;
    input.focus();
  };
  const submit = async () => {
    if (create.disabled) return;
    const name = input.value.trim();
    if (!name) return fail("Name the collection.");
    busy(true);
    errorEl.hidden = true;
    try {
      const color = NEW_COLLECTION_COLORS[collections.length % NEW_COLLECTION_COLORS.length];
      const { body } = await api(session, "/collections", { method: "POST", body: JSON.stringify({ name, color }) });
      if (!collections.some((c) => c.id === body.id)) {
        collections.push(body);
        addOption(body);
      }
      form.collection.value = body.id;
      paint();
      busy(false);
      open(false);
      form.collection.focus();
    } catch (err) {
      busy(false);
      if (err instanceof ApiError && err.status === 401) return disconnect(EXPIRED);
      fail(`${err.message} The collection wasn't created.`);
    }
  };
  toggle.addEventListener("click", () => open(panel.hidden));
  n.querySelector('[data-action="cancel-collection"]').addEventListener("click", () => open(false));
  create.addEventListener("click", submit);
  input.addEventListener("input", () => (errorEl.hidden = true));
  input.addEventListener("keydown", (e) => {
    // Enter creates the collection; it never saves the link.
    if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      submit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      open(false);
    }
  });
}

/** Tag chips: Enter or comma adds, Backspace in an empty field removes the last, duplicates are skipped. */
function setupTags(n, libraryTags) {
  const input = n.querySelector("#tags");
  const list = slot(n, "chip-list");
  const box = slot(n, "chips");
  const datalist = n.querySelector("#tag-options");
  for (const t of libraryTags) datalist.append(Object.assign(document.createElement("option"), { value: t.name }));
  let tags = [];

  const draw = () => {
    list.replaceChildren(
      ...tags.map((tag) => {
        const li = Object.assign(document.createElement("li"), { className: "chip" });
        li.append(Object.assign(document.createElement("span"), { textContent: `#${tag}` }));
        const remove = Object.assign(document.createElement("button"), { type: "button", innerHTML: ICON_X });
        remove.setAttribute("aria-label", `Remove tag ${tag}`);
        remove.addEventListener("click", () => {
          tags = tags.filter((t) => t !== tag);
          draw();
          input.focus();
        });
        li.append(remove);
        return li;
      }),
    );
    input.placeholder = tags.length ? "" : "Add tags…";
  };
  const commit = () => {
    if (!input.value.trim()) return;
    tags = addTags(tags, input.value);
    input.value = "";
    draw();
  };

  input.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" && !(e.ctrlKey || e.metaKey)) || e.key === ",") {
      e.preventDefault(); // never submit the form from the tag field (Ctrl+Enter does)
      commit();
    } else if (e.key === "Backspace" && !input.value && tags.length) {
      tags = tags.slice(0, -1);
      draw();
    }
  });
  // A pasted or typed list ("ai, hiring, ") becomes chips at each comma.
  input.addEventListener("input", () => {
    if (!input.value.includes(",")) return;
    const parts = input.value.split(",");
    const rest = parts.pop();
    tags = addTags(tags, parts.join(","));
    input.value = rest.trimStart();
    draw();
  });
  input.addEventListener("blur", commit);
  box.addEventListener("click", (e) => e.target === box && input.focus());
  draw();
  return () => {
    commit();
    return tags;
  };
}

function setupNotes(n) {
  const toggle = n.querySelector('[data-action="add-note"]');
  const field = n.querySelector("#notes-field");
  toggle.addEventListener("click", () => {
    field.hidden = false;
    toggle.hidden = true;
    toggle.setAttribute("aria-expanded", "true");
    field.querySelector("textarea").focus();
  });
}

function showSaved(session, id, title, label) {
  render("tpl-saved", (s) => {
    slot(s, "source").textContent = label;
    slot(s, "title").textContent = title;
    slot(s, "link").href = `${session.apiBase}/posts/${id}`;
    queueMicrotask(() => slot(view, "link")?.focus());
  });
}

function showDuplicate(session, duplicate, { message, label } = {}) {
  render("tpl-duplicate", (n) => {
    slot(n, "title").textContent = duplicate.title ?? "";
    slot(n, "title").hidden = !duplicate.title;
    if (label) {
      slot(n, "source").textContent = label;
      slot(n, "source").hidden = false;
    }
    if (message) {
      slot(n, "message").textContent = message;
      slot(n, "message").hidden = false;
    }
    slot(n, "link").href = `${session.apiBase}/posts/${duplicate.id}`;
  });
}

/** Fill the preview card with the link's public metadata from the web app (D-037), when there is any. */
async function enrichPreview(session, n, lookup, preview, form) {
  if (lookup.isLinkedIn) return null;
  let body;
  try {
    ({ body } = await api(session, `/posts/preview?url=${encodeURIComponent(lookup.url)}`));
  } catch {
    return null; // keep the basic preview; saving still works
  }
  const p = body?.preview;
  // The form may have been left (saved, or another link opened) while this was loading.
  if (!p || !form.isConnected) return body?.label ?? null;
  if (p.title) {
    slot(n, "preview-title").textContent = p.title;
    slot(n, "preview-title").classList.remove("fallback");
    // Use the page's own title unless you've typed one, or the tab already gave a good one.
    if (!preview.titleFromTab && form.title.value.trim() === preview.suggestedTitle) form.title.value = p.title.slice(0, 200);
  }
  // "GitHub", "YouTube", "Paper · arxiv.org", "Article · example.com"; plain websites keep the host.
  const host = (lookup.host ?? "").replace(/^www\./, "");
  if (body.label && body.label !== "Website") {
    slot(n, "source").textContent = ["GitHub", "YouTube"].includes(body.label) ? body.label : `${body.label} · ${host}`;
  }
  if (body.meta?.length) {
    const meta = slot(n, "meta");
    meta.textContent = body.meta
      .filter((m, i) => !(p.youtube?.durationSeconds && p.image && i === body.meta.length - 1)) // shown on the thumbnail
      .filter((m) => m !== p.title) // GitHub: "owner/repo" is already the title
      .join(" · ");
    meta.hidden = !meta.textContent;
  }
  if (p.description) {
    slot(n, "desc").textContent = p.description;
    slot(n, "desc").hidden = false;
  }
  const thumb = slot(n, "thumb");
  const iconSrc = p.github?.avatar ?? (thumb.querySelector("img") ? null : p.favicon);
  if (iconSrc) {
    const img = Object.assign(document.createElement("img"), { alt: "", referrerPolicy: "no-referrer", className: p.github?.avatar ? "avatar" : "" });
    img.addEventListener("load", () => thumb.replaceChildren(img), { once: true });
    img.src = iconSrc;
  }
  if (p.image) {
    const media = slot(n, "media");
    media.style.aspectRatio = p.type === "youtube" ? "16 / 9" : "1.91 / 1";
    const img = Object.assign(document.createElement("img"), { alt: "", referrerPolicy: "no-referrer" });
    img.addEventListener("load", () => (media.hidden = false), { once: true });
    img.addEventListener("error", () => media.remove(), { once: true });
    img.src = p.image;
    media.append(img);
    if (p.youtube?.durationSeconds) media.append(Object.assign(document.createElement("span"), { className: "time", textContent: body.meta.at(-1) }));
  }
  return body.label ?? null;
}

function showForm(session, library, lookup, tab, origin) {
  render("tpl-form", (n) => {
    const form = n.querySelector("form");
    const preview = fillPreview(n, lookup, tab);
    const note = slot(n, "resolution");
    let typeLabel = null;
    if (origin) {
      note.textContent = origin;
      note.hidden = false;
    } else if (lookup.resolution?.status === "resolved") {
      note.textContent = `Short link ${lookup.resolution.from} leads here.`;
      note.hidden = false;
    } else if (lookup.resolution?.status === "failed") {
      note.textContent = `Couldn't check where this short link leads. ${lookup.resolution.message} You can still save the short link.`;
      note.classList.add("warn");
      note.hidden = false;
    } else if (lookup.removedParams?.length) {
      note.textContent = `Removed tracking: ${lookup.removedParams.join(", ")}`;
      note.hidden = false;
    }
    form.title.value = preview.suggestedTitle;
    setupCollection(session, form, n, library.collections);
    const readTags = setupTags(n, library.tags);
    setupNotes(n);

    const errorEl = slot(n, "error");
    const submit = form.querySelector('button[type="submit"]');
    const label = slot(n, "save-label");
    const busy = (on) => {
      submit.disabled = on;
      submit.setAttribute("aria-busy", String(on));
      label.textContent = on ? "Saving…" : "Save to Postshelf";
    };
    form.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        form.requestSubmit();
      }
    });
    form.title.addEventListener("input", () => (errorEl.hidden = true));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (submit.disabled) return;
      errorEl.hidden = true;
      const title = form.title.value.trim();
      if (!title) {
        errorEl.textContent = "Add a title so you can find this later.";
        errorEl.hidden = false;
        form.title.focus();
        return;
      }
      const tags = readTags();
      busy(true);
      try {
        const { body } = await api(session, "/posts", {
          method: "POST",
          body: JSON.stringify({ url: lookup.url, originalUrl: lookup.originalUrl ?? null, title, notes: form.notes.value, collectionId: form.collection.value || null, tags }),
        });
        await chrome.storage.local.set({ lastCollectionId: form.collection.value || null });
        const shown = savedLabel(lookup, typeLabel);
        if (body.duplicate) return showDuplicate(session, { id: body.id }, { message: "It was already saved, so nothing new was added.", label: shown });
        showSaved(session, body.id, title, shown);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return disconnect(EXPIRED);
        errorEl.textContent = `${err.message} Nothing was saved. Check it, then try again.`;
        errorEl.hidden = false;
        busy(false);
        submit.focus();
      }
    });
    queueMicrotask(() => (form.title.value ? form.title.select() : form.title.focus()));
    enrichPreview(session, view, lookup, preview, form).then((l) => (typeLabel = l));
  });
}

// Where the right-clicked URL came from (see capture.js), for the hint above the field.
const SOURCE_HINTS = {
  link: "The link you right-clicked.",
  image: "The image you right-clicked.",
  video: "The video you right-clicked.",
  audio: "The audio you right-clicked.",
  player: "The page of the video player you right-clicked.",
  selection: "The link in the text you selected.",
  "linkedin-post": "The LinkedIn post you right-clicked.",
  page: "This page's address.",
};

// Side panel step 1: the URL that was right-clicked (editable), or an empty field to paste one.
function showUrlStep(session, pending) {
  const url = typeof pending?.url === "string" ? pending.url : null;
  render("tpl-url", (n) => {
    const from = SOURCE_HINTS[pending?.source] ?? "Captured from your right-click.";
    const note = pending?.note ? ` ${pending.note}` : "";
    slot(n, "hint").textContent = url
      ? `${from}${note} Check it, then continue.`
      : `${pending?.note ? pending.note + " " : ""}Right-click anywhere on a page and choose Save to Postshelf, or paste a link here.`;
    const input = n.querySelector("#post-url");
    const button = n.querySelector('[data-action="continue"]');
    input.value = url ?? "";
    const sync = () => (button.disabled = !input.value.trim());
    const go = () => input.value.trim() && start(session, input.value.trim());
    input.addEventListener("input", sync);
    input.addEventListener("keydown", (e) => e.key === "Enter" && go());
    button.addEventListener("click", go);
    sync();
    queueMicrotask(() => (url ? button : input).focus());
  });
}

// The background worker leaves the right-clicked URL in session storage. Take it once it's
// final; while it's still finding the LinkedIn post ("detecting"), leave it there.
async function readPending() {
  const { pendingUrl } = await chrome.storage.session.get("pendingUrl");
  if (!pendingUrl) return null;
  if (!pendingUrl.detecting) await chrome.storage.session.remove("pendingUrl");
  return pendingUrl;
}

function showPending(session, pending) {
  if (pending?.detecting) {
    return render("tpl-detecting");
  }
  showUrlStep(session, pending);
}

const EXPIRED = "This browser's connection to Postshelf has ended: it was revoked or has expired. Connect again to keep saving.";

async function start(session, url, tab = null, { tabId = null, origin = null } = {}) {
  const loading = Object.assign(document.createElement("div"), { className: "state" });
  loading.append(Object.assign(document.createElement("span"), { className: "spinner" }), Object.assign(document.createElement("p"), { className: "muted", textContent: "Checking the link…" }));
  view.replaceChildren(loading);
  try {
    const linkedInPage = Boolean(url) && isLinkedInNonPost(url);
    const [{ body: library }, lookupRes] = await Promise.all([
      api(session, "/me"),
      linkedInPage ? null : api(session, `/posts/lookup?url=${encodeURIComponent(url)}`),
    ]);
    const lookup = lookupRes?.body;
    footer.hidden = false;
    document.getElementById("account").textContent = library.user?.email ?? "";
    const lib = document.getElementById("open-library");
    lib.href = `${session.apiBase}/posts`;
    lib.hidden = false;

    if (linkedInPage) return showLinkedInPage(session, url, tabId);
    if (!lookup.valid) return showNotPost(session, url ? lookup.message : "Open a page, or paste a link below.");
    if (lookup.duplicate) return showDuplicate(session, lookup.duplicate, { label: savedLabel(lookup, null) });
    showForm(session, library, lookup, tab, origin);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return disconnect(EXPIRED);
    showError(err.message, () => start(session, url, tab, { tabId, origin }));
  }
}

async function disconnect(reason) {
  await chrome.storage.local.remove(["token", "apiBase"]);
  showConnect(reason);
}

// Footer menu: account options (Disconnect).
const menuButton = document.getElementById("account-menu");
const menu = document.getElementById("account-options");
function setMenu(open) {
  menu.hidden = !open;
  menuButton.setAttribute("aria-expanded", String(open));
  if (open) menu.querySelector("button").focus();
}
menuButton.addEventListener("click", () => setMenu(menu.hidden));
document.addEventListener("click", (e) => !menu.hidden && !e.target.closest(".menu-wrap") && setMenu(false));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !menu.hidden) {
    setMenu(false);
    menuButton.focus();
  }
});
document.getElementById("disconnect").addEventListener("click", () => {
  setMenu(false);
  disconnect();
});

(async () => {
  const session = await getSession();
  if (!isPanel) {
    if (!session) return showConnect();
    const { url, tab, tabId } = await currentTab();
    return start(session, url, tab, { tabId });
  }
  // Side panel: show the URL step now, and again whenever another post is right-clicked
  // while the panel stays open.
  chrome.storage.onChanged.addListener(async (changes, area) => {
    // Connected from the web app while the panel was open.
    if (area === "local" && changes.token?.newValue) {
      const current = await getSession();
      if (current) showPending(current, await readPending());
      return;
    }
    if (area !== "session" || !changes.pendingUrl?.newValue) return;
    const current = await getSession();
    const pending = await readPending();
    if (!current) return showConnect();
    if (pending) showPending(current, pending);
  });
  if (!session) return showConnect();
  const pending = await readPending();
  // Don't replace a step the change listener may already have rendered.
  if (pending || document.getElementById("loading")) showPending(session, pending);
})();
