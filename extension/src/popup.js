import { ApiError, api } from "./api.js";
import { DEFAULT_APP_ORIGIN } from "./config.js";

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

function showConnect() {
  footer.hidden = true;
  document.getElementById("open-library").hidden = true;
  render("tpl-connect", (n) => {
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

async function currentTabUrl() {
  if (params.get("url")) return params.get("url");
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.url ?? "";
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

function showForm(session, library, lookup) {
  render("tpl-form", (n) => {
    const form = n.querySelector("form");
    slot(n, "url").textContent = lookup.url;
    slot(n, "url").title = lookup.url;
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
    form.title.value = lookup.suggestedTitle ?? "";
    for (const c of library.collections) {
      const opt = document.createElement("option");
      opt.value = c.id;
      opt.textContent = `${c.icon ? c.icon + " " : ""}${c.name}`;
      form.collection.append(opt);
    }
    const datalist = n.querySelector("#tag-options");
    for (const t of library.tags) {
      const opt = document.createElement("option");
      opt.value = t.name;
      datalist.append(opt);
    }
    chrome.storage.local.get("lastCollectionId").then(({ lastCollectionId }) => {
      if (lastCollectionId && library.collections.some((c) => c.id === lastCollectionId)) form.collection.value = lastCollectionId;
    });

    const errorEl = slot(n, "error");
    const submit = form.querySelector('button[type="submit"]');
    form.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) form.requestSubmit();
    });
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      errorEl.hidden = true;
      const title = form.title.value.trim();
      if (!title) {
        errorEl.textContent = "Add a title.";
        errorEl.hidden = false;
        form.title.focus();
        return;
      }
      const tags = [...new Set(form.tags.value.split(",").map((t) => t.trim().replace(/^#+/, "")).filter(Boolean))].slice(0, 20);
      submit.disabled = true;
      submit.textContent = "Saving…";
      try {
        const { body } = await api(session, "/posts", {
          method: "POST",
          body: JSON.stringify({ url: lookup.url, originalUrl: lookup.originalUrl ?? null, title, notes: form.notes.value, collectionId: form.collection.value || null, tags }),
        });
        await chrome.storage.local.set({ lastCollectionId: form.collection.value || null });
        render("tpl-saved", (s) => {
          slot(s, "link").href = `${session.apiBase}/posts/${body.id}`;
        });
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return disconnect();
        errorEl.textContent = err.message;
        errorEl.hidden = false;
        submit.disabled = false;
        submit.textContent = "Save post";
      }
    });
    queueMicrotask(() => form.title.select());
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

async function start(session, url) {
  view.replaceChildren(Object.assign(document.createElement("p"), { className: "muted center", textContent: "Loading…" }));
  try {
    const [{ body: library }, { body: lookup }] = await Promise.all([
      api(session, "/me"),
      api(session, `/posts/lookup?url=${encodeURIComponent(url)}`),
    ]);
    footer.hidden = false;
    document.getElementById("account").textContent = library.user?.email ?? "";
    const lib = document.getElementById("open-library");
    lib.href = `${session.apiBase}/dashboard`;
    lib.target = "_blank";
    lib.hidden = false;

    if (!lookup.valid) return showNotPost(session, url ? lookup.message : "Open a page, or paste a link below.");
    if (lookup.duplicate) {
      return render("tpl-duplicate", (n) => {
        slot(n, "title").textContent = lookup.duplicate.title;
        slot(n, "link").href = `${session.apiBase}/posts/${lookup.duplicate.id}`;
      });
    }
    showForm(session, library, lookup);
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return disconnect();
    showError(err.message, () => start(session, url));
  }
}

async function disconnect() {
  await chrome.storage.local.remove(["token", "apiBase"]);
  showConnect();
}

document.getElementById("disconnect").addEventListener("click", disconnect);

(async () => {
  const session = await getSession();
  if (!isPanel) {
    if (!session) return showConnect();
    return start(session, await currentTabUrl());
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
