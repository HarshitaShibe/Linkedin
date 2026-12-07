import { ApiError, api } from "./api.js";
import { DEFAULT_APP_ORIGIN } from "./config.js";
import { addTags, buildPreview } from "./preview.js";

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

/** The link to save in the toolbar popup, plus the tab's title and favicon (activeTab) for the preview. */
async function currentTab() {
  if (params.get("url")) return { url: params.get("url"), tab: null };
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return { url: tab?.url ?? "", tab: tab ? { url: tab.url, title: tab.title, favIconUrl: tab.favIconUrl } : null };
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

function showSaved(session, id, title) {
  render("tpl-saved", (s) => {
    slot(s, "title").textContent = title;
    slot(s, "link").href = `${session.apiBase}/posts/${id}`;
  });
}

function showDuplicate(session, duplicate, message) {
  render("tpl-duplicate", (n) => {
    if (message) n.querySelector("p").textContent = message;
    else slot(n, "title").textContent = duplicate.title;
    slot(n, "link").href = `${session.apiBase}/posts/${duplicate.id}`;
  });
}

function showForm(session, library, lookup, tab) {
  render("tpl-form", (n) => {
    const form = n.querySelector("form");
    const preview = fillPreview(n, lookup, tab);
    const note = slot(n, "resolution");
    if (lookup.resolution?.status === "resolved") {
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
        if (body.duplicate) return showDuplicate(session, { id: body.id }, "This link was already in your library, so nothing new was added.");
        showSaved(session, body.id, title);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return disconnect(EXPIRED);
        errorEl.textContent = `${err.message} Nothing was saved. Check it, then try again.`;
        errorEl.hidden = false;
        busy(false);
        submit.focus();
      }
    });
    queueMicrotask(() => (form.title.value ? form.title.select() : form.title.focus()));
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

async function start(session, url, tab = null) {
  const loading = Object.assign(document.createElement("div"), { className: "state" });
  loading.append(Object.assign(document.createElement("span"), { className: "spinner" }), Object.assign(document.createElement("p"), { className: "muted", textContent: "Checking the link…" }));
  view.replaceChildren(loading);
  try {
    const [{ body: library }, { body: lookup }] = await Promise.all([
      api(session, "/me"),
      api(session, `/posts/lookup?url=${encodeURIComponent(url)}`),
    ]);
    footer.hidden = false;
    document.getElementById("account").textContent = library.user?.email ?? "";
    const lib = document.getElementById("open-library");
    lib.href = `${session.apiBase}/posts`;
    lib.hidden = false;

    if (!lookup.valid) return showNotPost(session, url ? lookup.message : "Open a page, or paste a link below.");
    if (lookup.duplicate) return showDuplicate(session, lookup.duplicate);
    showForm(session, library, lookup, tab);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return disconnect(EXPIRED);
    showError(err.message, () => start(session, url));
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
    const { url, tab } = await currentTab();
    return start(session, url, tab);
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
