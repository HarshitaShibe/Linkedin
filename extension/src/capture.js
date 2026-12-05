// Which URL a right-click "Save to Postshelf" refers to. Pure functions (unit-tested).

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

export function urlFromClick(info) {
  if (info.linkUrl) return info.linkUrl;
  if (info.selectionText) {
    const fromText = urlFromSelection(info.selectionText);
    if (fromText) return fromText;
  }
  return info.pageUrl ?? null;
}
