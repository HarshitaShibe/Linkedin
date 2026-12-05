/**
 * Advanced search syntax, parsed into a structured query (and back).
 *
 *   pricing growth          both words (anywhere: title, notes, description, author, link)
 *   "cold email"            exact phrase
 *   -hiring  -"job post"    exclude
 *   title:pricing           in the title          notes:idea      in your notes
 *   author:"Jane Doe"       by author (by: also)  site:arxiv.org  from a website (domain:)
 *   tag:ai  #ai             with tag (all given)  in:"Growth"     in a collection (collection:); in:unsorted
 *   is:favorite|archived|inbox|unsorted          has:notes|tags|description|author|shortlink
 *   after:2026-01-31  before:2026-12-31          saved on/after, before (dates)
 *
 * Unknown "x:y" is treated as plain text. Problems become warnings, never errors.
 */

export const IS_VALUES = ["favorite", "archived", "inbox", "unsorted"] as const;
export const HAS_VALUES = ["notes", "tags", "description", "author", "shortlink"] as const;
export type IsValue = (typeof IS_VALUES)[number];
export type HasValue = (typeof HAS_VALUES)[number];

export interface SearchQuery {
  words: string[];
  phrases: string[];
  exclude: string[];
  title: string[];
  notes: string[];
  authors: string[];
  sites: string[];
  tags: string[];
  collections: string[];
  is: IsValue[];
  has: HasValue[];
  after: string | null;
  before: string | null;
  warnings: string[];
}

export const emptyQuery = (): SearchQuery => ({
  words: [],
  phrases: [],
  exclude: [],
  title: [],
  notes: [],
  authors: [],
  sites: [],
  tags: [],
  collections: [],
  is: [],
  has: [],
  after: null,
  before: null,
  warnings: [],
});

const ALIASES: Record<string, keyof SearchQuery | "is" | "has"> = {
  title: "title",
  notes: "notes",
  note: "notes",
  author: "authors",
  by: "authors",
  site: "sites",
  domain: "sites",
  tag: "tags",
  in: "collections",
  collection: "collections",
  is: "is",
  has: "has",
  after: "after",
  before: "before",
};

const IS_ALIASES: Record<string, IsValue> = { favorite: "favorite", favorites: "favorite", fav: "favorite", starred: "favorite", archived: "archived", archive: "archived", inbox: "inbox", unsorted: "unsorted" };
const HAS_ALIASES: Record<string, HasValue> = { notes: "notes", note: "notes", tags: "tags", tag: "tags", description: "description", author: "author", shortlink: "shortlink", short: "shortlink" };

/** Tokens: optional "-", optional "key:", then a "quoted value" or a bare word. */
const TOKEN = /(-)?(?:([a-z]+):)?(?:"([^"]*)"?|(\S+))/gi;

const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

function pushUnique<T>(list: T[], value: T) {
  if (!list.includes(value)) list.push(value);
}

export function parseSearchQuery(input: string | null | undefined): SearchQuery {
  const q = emptyQuery();
  const text = (input ?? "").slice(0, 500);
  for (const m of text.matchAll(TOKEN)) {
    const [raw, neg, keyRaw, quoted, bare] = m;
    const key = keyRaw?.toLowerCase();
    const field = key ? ALIASES[key] : undefined;
    let value = (quoted ?? bare ?? "").trim();
    if (!value && quoted === undefined) continue;

    if (key && !field) {
      // Unknown operator such as "http:" or "note-to-self:": keep it as text.
      value = `${keyRaw}:${quoted ?? bare ?? ""}`;
    }
    if (!key || !field) {
      if (!value) continue;
      const dangling = /^([a-z]+):$/i.exec(value);
      if (dangling && ALIASES[dangling[1].toLowerCase()]) {
        q.warnings.push(`“${value}” has no value.`);
        continue;
      }
      if (value.startsWith("#") && !neg && value.length > 1) {
        pushUnique(q.tags, value.slice(1).toLowerCase());
        continue;
      }
      const isPhrase = quoted !== undefined && !key;
      if (neg) pushUnique(q.exclude, value.toLowerCase());
      else if (isPhrase && /\s/.test(value)) pushUnique(q.phrases, value.toLowerCase());
      else pushUnique(q.words, value.toLowerCase());
      continue;
    }
    if (!value) {
      q.warnings.push(`“${raw}” has no value.`);
      continue;
    }
    if (neg) {
      q.warnings.push(`“${raw}”: excluding with ${key}: isn't supported; ignored.`);
      continue;
    }
    const v = value.toLowerCase();
    switch (field) {
      case "is": {
        const val = IS_ALIASES[v];
        if (val) pushUnique(q.is, val);
        else q.warnings.push(`is:${value} isn't known. Try ${IS_VALUES.join(", ")}.`);
        break;
      }
      case "has": {
        const val = HAS_ALIASES[v];
        if (val) pushUnique(q.has, val);
        else q.warnings.push(`has:${value} isn't known. Try ${HAS_VALUES.join(", ")}.`);
        break;
      }
      case "after":
      case "before":
        if (isDate(value)) q[field] = value;
        else q.warnings.push(`${key}: needs a date like 2026-01-31.`);
        break;
      case "collections":
        if (v === "unsorted") pushUnique(q.is, "unsorted");
        else pushUnique(q.collections, v);
        break;
      case "sites":
        pushUnique(q.sites, v.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, ""));
        break;
      case "tags":
        pushUnique(q.tags, v.replace(/^#/, ""));
        break;
      default:
        pushUnique(q[field as "title" | "notes" | "authors"], v);
    }
  }
  return q;
}

const quote = (v: string) => (/[\s"]/.test(v) || v === "" ? `"${v.replace(/"/g, "")}"` : v);

/** Turn a structured query back into the search-box text. */
export function formatSearchQuery(q: Partial<SearchQuery>): string {
  const parts: string[] = [];
  for (const w of q.words ?? []) parts.push(quote(w));
  for (const p of q.phrases ?? []) parts.push(`"${p.replace(/"/g, "")}"`);
  for (const e of q.exclude ?? []) parts.push(`-${quote(e)}`);
  for (const v of q.title ?? []) parts.push(`title:${quote(v)}`);
  for (const v of q.notes ?? []) parts.push(`notes:${quote(v)}`);
  for (const v of q.authors ?? []) parts.push(`author:${quote(v)}`);
  for (const v of q.sites ?? []) parts.push(`site:${quote(v)}`);
  for (const v of q.tags ?? []) parts.push(`tag:${quote(v)}`);
  for (const v of q.collections ?? []) parts.push(`in:${quote(v)}`);
  for (const v of q.is ?? []) parts.push(`is:${v}`);
  for (const v of q.has ?? []) parts.push(`has:${v}`);
  if (q.after) parts.push(`after:${q.after}`);
  if (q.before) parts.push(`before:${q.before}`);
  return parts.join(" ");
}

/** True when the query asks for anything at all. */
export function hasCriteria(q: SearchQuery): boolean {
  return (
    q.words.length + q.phrases.length + q.exclude.length + q.title.length + q.notes.length + q.authors.length + q.sites.length + q.tags.length + q.collections.length + q.is.length + q.has.length > 0 ||
    Boolean(q.after || q.before)
  );
}

/** The plain text a user is looking for (for highlighting matches). */
export function highlightTerms(q: SearchQuery): string[] {
  return [...q.words, ...q.phrases, ...q.title, ...q.notes].filter((t) => t.length >= 2);
}

export type Segment = { text: string; hit: boolean };

/** Split text into plain and matching segments (case-insensitive), for <mark>. */
export function highlight(text: string, terms: string[]): Segment[] {
  const ts = [...new Set(terms.map((t) => t.toLowerCase()).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!text || ts.length === 0) return [{ text, hit: false }];
  const re = new RegExp(`(${ts.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi");
  return text
    .split(re)
    .filter((s) => s !== "")
    .map((s) => ({ text: s, hit: ts.includes(s.toLowerCase()) }));
}

/** A short excerpt of `text` around the first match, or null when nothing matches. */
export function excerpt(text: string | null | undefined, terms: string[], radius = 60): string | null {
  if (!text) return null;
  const lower = text.toLowerCase();
  let at = -1;
  let len = 0;
  for (const t of terms) {
    const i = lower.indexOf(t.toLowerCase());
    if (i !== -1 && (at === -1 || i < at)) {
      at = i;
      len = t.length;
    }
  }
  if (at === -1) return null;
  const start = Math.max(0, at - radius);
  const end = Math.min(text.length, at + len + radius);
  return `${start > 0 ? "…" : ""}${text.slice(start, end).replace(/\s+/g, " ").trim()}${end < text.length ? "…" : ""}`;
}
