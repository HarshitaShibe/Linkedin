/**
 * Smart Inbox suggestions: where a newly saved post probably belongs.
 *
 * Deterministic and explainable, computed only from the library itself (no AI,
 * no network): every suggestion carries the reason it was made.
 *
 * Signals, strongest first:
 *   - same author as posts already filed in a collection / tagged with a tag
 *   - same website (not LinkedIn, which says nothing about the topic)
 *   - words in the title/description that match a collection's or tag's name
 */
import { linkInfo } from "@/lib/save-url";

export interface InboxPost {
  id: string;
  url: string;
  title: string;
  description: string | null;
  author_name: string | null;
}

/** An already organised post in the same library. */
export interface FiledPost {
  url: string;
  author_name: string | null;
  collection_id: string | null;
  tag_ids: string[];
}

export interface NamedItem {
  id: string;
  name: string;
  description?: string | null;
}

export interface Suggestion {
  id: string;
  name: string;
  score: number;
  reason: string;
}

export interface InboxSuggestions {
  collections: Suggestion[];
  tags: Suggestion[];
}

const STOPWORDS = new Set(
  "the and for with from that this your you are was were have has had not but our out how why what when who all can will just into about more than over under them they their its it's his her she him get got new use using via per one two".split(
    " ",
  ),
);

/** Lowercase content words (3+ letters, no stopwords), with a simple plural fold. */
export function words(text: string | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const raw of (text ?? "").toLowerCase().normalize("NFKD").split(/[^\p{L}\p{N}]+/u)) {
    if (raw.length < 3 || STOPWORDS.has(raw) || /^\d+$/.test(raw)) continue;
    out.add(raw.length > 4 && raw.endsWith("s") && !raw.endsWith("ss") ? raw.slice(0, -1) : raw);
  }
  return out;
}

const normAuthor = (a: string | null | undefined) => (a ?? "").trim().toLowerCase().replace(/\s+/g, " ");

function topicHost(url: string): string {
  const { host, isLinkedIn } = linkInfo(url);
  return isLinkedIn ? "" : host;
}

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

interface Score {
  score: number;
  reasons: { weight: number; text: string }[];
}

function add(map: Map<string, Score>, id: string, weight: number, text: string) {
  const s = map.get(id) ?? { score: 0, reasons: [] };
  s.score += weight;
  s.reasons.push({ weight, text });
  map.set(id, s);
}

function rank(map: Map<string, Score>, items: NamedItem[], min: number, limit: number): Suggestion[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  return [...map.entries()]
    .filter(([id, s]) => byId.has(id) && s.score >= min)
    .map(([id, s]) => ({
      id,
      name: byId.get(id)!.name,
      score: s.score,
      reason: s.reasons.sort((a, b) => b.weight - a.weight)[0].text,
    }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export const MIN_SCORE = 2;

export function suggestForPost(post: InboxPost, filed: FiledPost[], collections: NamedItem[], tags: NamedItem[]): InboxSuggestions {
  const author = normAuthor(post.author_name);
  const host = topicHost(post.url);
  const text = words(`${post.title} ${post.description ?? ""}`);

  const col = new Map<string, Score>();
  const tag = new Map<string, Score>();

  // History: same author / same website.
  const byAuthorCol = new Map<string, number>();
  const byHostCol = new Map<string, number>();
  const byAuthorTag = new Map<string, number>();
  const byHostTag = new Map<string, number>();
  for (const f of filed) {
    const sameAuthor = author !== "" && normAuthor(f.author_name) === author;
    const sameHost = host !== "" && topicHost(f.url) === host;
    if (!sameAuthor && !sameHost) continue;
    if (f.collection_id) {
      if (sameAuthor) byAuthorCol.set(f.collection_id, (byAuthorCol.get(f.collection_id) ?? 0) + 1);
      if (sameHost) byHostCol.set(f.collection_id, (byHostCol.get(f.collection_id) ?? 0) + 1);
    }
    for (const t of f.tag_ids) {
      if (sameAuthor) byAuthorTag.set(t, (byAuthorTag.get(t) ?? 0) + 1);
      if (sameHost) byHostTag.set(t, (byHostTag.get(t) ?? 0) + 1);
    }
  }
  const who = post.author_name?.trim();
  for (const [id, n] of byAuthorCol) add(col, id, 3 + Math.min(n, 3), `${plural(n, "post")} by ${who} ${n === 1 ? "is" : "are"} here`);
  for (const [id, n] of byHostCol) add(col, id, 2 + Math.min(n, 3), `${plural(n, "post")} from ${host} ${n === 1 ? "is" : "are"} here`);
  for (const [id, n] of byAuthorTag) add(tag, id, 3 + Math.min(n, 3), `Used on ${plural(n, "post")} by ${who}`);
  for (const [id, n] of byHostTag) add(tag, id, 2 + Math.min(n, 3), `Used on ${plural(n, "post")} from ${host}`);

  // Words: the post mentions the collection's or tag's name.
  for (const c of collections) {
    const nameWords = words(c.name);
    const hits = [...nameWords].filter((w) => text.has(w));
    if (hits.length) add(col, c.id, 2 * hits.length, `Mentions “${hits[0]}”`);
    else {
      const descHits = [...words(c.description)].filter((w) => text.has(w));
      if (descHits.length >= 2) add(col, c.id, 2, `Matches the collection's description (“${descHits[0]}”)`);
    }
  }
  for (const t of tags) {
    const hits = [...words(t.name)].filter((w) => text.has(w));
    if (hits.length) add(tag, t.id, 3 * hits.length, `Mentions “${hits[0]}”`);
  }

  return { collections: rank(col, collections, MIN_SCORE, 2), tags: rank(tag, tags, MIN_SCORE, 4) };
}
