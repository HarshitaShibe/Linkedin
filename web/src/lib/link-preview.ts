import { z } from "zod";

/**
 * Link previews (D-037): what a saved link's own public metadata says about it.
 * Pure helpers shared by the server (fetching, parsing) and the UI (cards, detail
 * page, the extension's preview API). Nothing here is invented: a field is set only
 * when the page or API states it, and missing fields are simply left out.
 */

export const PREVIEW_TYPES = ["article", "paper", "github", "youtube", "website"] as const;
export type PreviewType = (typeof PREVIEW_TYPES)[number];

export const PREVIEW_TYPE_LABEL: Record<PreviewType | "linkedin", string> = {
  linkedin: "LinkedIn",
  article: "Article",
  paper: "Paper",
  github: "GitHub",
  youtube: "YouTube",
  website: "Website",
};

const httpsUrl = z
  .string()
  .max(2048)
  .refine((u) => {
    try {
      return new URL(u).protocol === "https:";
    } catch {
      return false;
    }
  });
const text = (max: number) => z.string().trim().min(1).max(max);

export const linkPreviewSchema = z.object({
  type: z.enum(PREVIEW_TYPES),
  title: text(300).optional(),
  description: text(600).optional(),
  image: httpsUrl.optional(),
  siteName: text(120).optional(),
  favicon: httpsUrl.optional(),
  author: text(160).optional(),
  authors: z.array(text(160)).max(12).optional(),
  venue: text(200).optional(),
  published: text(40).optional(),
  pdfUrl: httpsUrl.optional(),
  isPdf: z.boolean().optional(),
  github: z
    .object({
      owner: text(100),
      repo: text(100),
      language: text(60).optional(),
      stars: z.number().int().min(0).optional(),
      avatar: httpsUrl.optional(),
    })
    .optional(),
  youtube: z
    .object({
      channel: text(160).optional(),
      durationSeconds: z.number().int().min(1).max(60 * 60 * 24 * 7).optional(),
    })
    .optional(),
});
export type LinkPreview = z.infer<typeof linkPreviewSchema>;

/**
 * Read a stored preview defensively: it was written with the saver's own access, so it gets
 * the same distrust as any user input. Unknown or invalid fields are dropped, never shown.
 */
export function parseStoredPreview(raw: unknown): LinkPreview | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (!PREVIEW_TYPES.includes(r.type as PreviewType)) return null;
  const out: Record<string, unknown> = { type: r.type };
  for (const [key, schema] of Object.entries(linkPreviewSchema.shape)) {
    if (key === "type" || r[key] === undefined) continue;
    const parsed = schema.safeParse(r[key]);
    if (parsed.success && parsed.data !== undefined) out[key] = parsed.data;
  }
  return out as LinkPreview;
}

/** True when there's something worth showing beyond the host. */
export function hasPreviewContent(p: LinkPreview | null): p is LinkPreview {
  return Boolean(p && (p.title || p.description || p.image || p.author || p.authors?.length || p.github || p.youtube?.channel || p.isPdf));
}

// ---------------------------------------------------------------------------
// Display

export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function formatCount(n: number): string {
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export function formatAuthors(authors: string[], max = 3): string {
  if (authors.length <= max) return authors.join(", ");
  return `${authors.slice(0, max).join(", ")} et al.`;
}

/** The short facts under a preview's title, by type ("Vercel · TypeScript · ★ 130k"). */
export function previewMeta(p: LinkPreview, host: string): string[] {
  const site = p.siteName ?? host.replace(/^www\./, "");
  const parts: (string | undefined)[] = [];
  switch (p.type) {
    case "github":
      parts.push(
        p.github ? `${p.github.owner}/${p.github.repo}` : site,
        p.github?.language,
        p.github?.stars !== undefined ? `★ ${formatCount(p.github.stars)}` : undefined,
      );
      break;
    case "youtube":
      parts.push(p.youtube?.channel ?? site, p.youtube?.durationSeconds ? formatDuration(p.youtube.durationSeconds) : undefined);
      break;
    case "paper":
      parts.push(p.authors?.length ? formatAuthors(p.authors) : p.author, p.venue ?? site, p.isPdf || p.pdfUrl ? "PDF" : undefined);
      break;
    case "article":
      parts.push(site, p.author);
      break;
    default:
      parts.push(site);
  }
  return parts.filter((x): x is string => Boolean(x));
}

/** Image boxes keep the source's shape: YouTube thumbnails are 16:9, link images 1.91:1. */
export const previewAspect = (p: LinkPreview) => (p.type === "youtube" ? "16 / 9" : "1.91 / 1");

// ---------------------------------------------------------------------------
// Recognising special links (no network)

export function youtubeVideoId(raw: string): string | null {
  try {
    const u = new URL(raw);
    const host = u.hostname.replace(/^(www\.|m\.|music\.)/, "");
    let id: string | null = null;
    if (host === "youtu.be") id = u.pathname.slice(1).split("/")[0];
    else if (host === "youtube.com" || host === "youtube-nocookie.com") {
      if (u.pathname === "/watch") id = u.searchParams.get("v");
      else id = /^\/(?:shorts|embed|live|v)\/([^/?#]+)/.exec(u.pathname)?.[1] ?? null;
    }
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

const GITHUB_RESERVED = new Set([
  "about", "apps", "collections", "contact", "customer-stories", "enterprise", "events", "explore", "features", "issues",
  "login", "marketplace", "new", "notifications", "orgs", "pricing", "pulls", "search", "security", "settings", "signup",
  "sponsors", "topics", "trending", "users", "codespaces", "copilot", "solutions", "resources", "readme", "site",
]);

/** owner/repo for a repository (or a page inside one), else null. */
export function githubRepo(raw: string): { owner: string; repo: string } | null {
  try {
    const u = new URL(raw);
    if (u.hostname !== "github.com" && u.hostname !== "www.github.com") return null;
    const [owner, repo] = u.pathname.split("/").filter(Boolean);
    if (!owner || !repo || GITHUB_RESERVED.has(owner.toLowerCase())) return null;
    if (!/^[\w.-]{1,100}$/.test(owner) || !/^[\w.-]{1,100}$/.test(repo)) return null;
    return { owner, repo: repo.replace(/\.git$/, "") };
  } catch {
    return null;
  }
}

/** arXiv PDF links point at the abstract page, which carries the paper's metadata. */
export function paperPageUrl(raw: string): string {
  try {
    const u = new URL(raw);
    if (/(^|\.)arxiv\.org$/.test(u.hostname)) {
      const m = /^\/pdf\/(.+?)(?:\.pdf)?$/.exec(u.pathname);
      if (m) return `https://arxiv.org/abs/${m[1]}`;
    }
    return raw;
  } catch {
    return raw;
  }
}

// ---------------------------------------------------------------------------
// HTML metadata (Open Graph, Twitter Card, standard meta, Highwire citation_*, JSON-LD)

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", middot: "·" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Collapse whitespace, strip tags, cap length on a word boundary. Empty → undefined. */
export function cleanText(raw: string | null | undefined, max: number): string | undefined {
  if (!raw) return undefined;
  let t = decodeEntities(raw.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
  if (!t) return undefined;
  if (t.length > max) {
    const cut = t.slice(0, max - 1);
    t = `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max * 0.6)).trimEnd()}…`;
  }
  return t;
}

/** An absolute https URL resolved against the page, or undefined. */
export function absoluteHttps(raw: string | null | undefined, base: string): string | undefined {
  if (!raw) return undefined;
  try {
    const u = new URL(decodeEntities(raw.trim()), base);
    if (u.protocol === "http:" && /^https:/.test(base)) u.protocol = "https:"; // same site, upgraded
    return u.protocol === "https:" && u.href.length <= 2048 ? u.href : undefined;
  } catch {
    return undefined;
  }
}

function attrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    out[m[1].toLowerCase()] = m[3] ?? m[4] ?? m[5] ?? "";
  }
  return out;
}

const ARTICLE_TYPES = new Set(["article", "newsarticle", "blogposting", "techarticle", "report", "scholarlyarticle", "analysisnewsarticle", "opinionnewsarticle"]);

interface JsonLdArticle {
  type: string;
  headline?: string;
  description?: string;
  author?: string;
  image?: string;
  published?: string;
}

function jsonLdName(v: unknown): string | undefined {
  if (typeof v === "string") return /^https?:/i.test(v) ? undefined : v;
  if (Array.isArray(v)) {
    const names = v.map(jsonLdName).filter(Boolean);
    return names.length ? names.slice(0, 3).join(", ") : undefined;
  }
  if (v && typeof v === "object" && typeof (v as { name?: unknown }).name === "string") return (v as { name: string }).name;
  return undefined;
}
function jsonLdImage(v: unknown): string | undefined {
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return jsonLdImage(v[0]);
  if (v && typeof v === "object" && typeof (v as { url?: unknown }).url === "string") return (v as { url: string }).url;
  return undefined;
}

function jsonLdArticles(html: string): JsonLdArticle[] {
  const found: JsonLdArticle[] = [];
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    if (m[1].length > 200_000) continue;
    let data: unknown;
    try {
      data = JSON.parse(m[1].trim());
    } catch {
      continue;
    }
    const queue: unknown[] = Array.isArray(data) ? [...data] : [data];
    for (let i = 0; i < queue.length && i < 50; i++) {
      const node = queue[i];
      if (!node || typeof node !== "object") continue;
      const o = node as Record<string, unknown>;
      if (Array.isArray(o["@graph"])) queue.push(...(o["@graph"] as unknown[]));
      const types = ([] as unknown[]).concat(o["@type"] ?? []).map((t) => String(t).toLowerCase());
      const type = types.find((t) => ARTICLE_TYPES.has(t));
      if (!type) continue;
      found.push({
        type,
        headline: typeof o.headline === "string" ? o.headline : typeof o.name === "string" ? o.name : undefined,
        description: typeof o.description === "string" ? o.description : undefined,
        author: jsonLdName(o.author),
        image: jsonLdImage(o.image),
        published: typeof o.datePublished === "string" ? o.datePublished : undefined,
      });
    }
  }
  return found;
}

/** Citation tags often write "Last, First"; show "First Last". */
export function personName(name: string): string {
  const m = /^([^,]+),\s*([^,]+)$/.exec(name);
  return m ? `${m[2].trim()} ${m[1].trim()}` : name;
}

const isUrlish = (s: string | undefined) => Boolean(s && /^(https?:)?\/\//i.test(s.trim()));

/**
 * Everything a page's <head> says about itself. `kind` decides between paper / article /
 * website; GitHub and YouTube are typed by their own fetchers.
 */
export function parseHtmlPreview(html: string, pageUrl: string, kind: "paper" | "page"): LinkPreview {
  // Only the head matters; cap the work on huge pages.
  const headEnd = html.search(/<\/head\s*>/i);
  const head = (headEnd > 0 ? html.slice(0, headEnd) : html).slice(0, 600_000);

  const meta = new Map<string, string[]>();
  for (const m of head.matchAll(/<meta\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const key = (a.property ?? a.name ?? a.itemprop ?? "").toLowerCase();
    if (!key || a.content === undefined) continue;
    meta.set(key, [...(meta.get(key) ?? []), a.content]);
  }
  const first = (...keys: string[]) => {
    for (const k of keys) {
      const v = meta.get(k)?.find((x) => x.trim());
      if (v) return v;
    }
    return undefined;
  };

  let favicon: string | undefined;
  for (const m of head.matchAll(/<link\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const rel = (a.rel ?? "").toLowerCase().split(/\s+/);
    if (rel.includes("icon") || rel.includes("apple-touch-icon")) {
      favicon = absoluteHttps(a.href, pageUrl) ?? favicon;
      if (rel.includes("apple-touch-icon") && favicon) break;
    }
  }

  const ld = jsonLdArticles(html.slice(0, 1_000_000))[0];
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1];

  const citationAuthors = (meta.get("citation_author") ?? meta.get("dc.creator") ?? [])
    .map((a) => cleanText(a, 160))
    .filter((a): a is string => Boolean(a))
    .map(personName);
  const isPaper = kind === "paper" || Boolean(first("citation_title"));

  const ogType = first("og:type")?.toLowerCase();
  const isArticle = !isPaper && (ogType === "article" || Boolean(ld) || Boolean(first("article:published_time")));

  const rawAuthor = first("author", "article:author", "parsely-author", "sailthru.author", "dc.creator");
  const author = cleanText(isUrlish(rawAuthor) ? ld?.author : (rawAuthor ?? ld?.author), 160);

  const preview: LinkPreview = {
    type: isPaper ? "paper" : isArticle ? "article" : "website",
    title: cleanText(first("citation_title", "og:title", "twitter:title", "dc.title") ?? ld?.headline ?? titleTag, 300),
    description: cleanText(first("citation_abstract", "og:description", "twitter:description", "description", "dc.description") ?? ld?.description, 600),
    image: absoluteHttps(first("og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src") ?? ld?.image, pageUrl),
    siteName: cleanText(first("og:site_name", "application-name", "citation_publisher"), 120),
    favicon,
  };
  if (isPaper) {
    if (citationAuthors.length) preview.authors = citationAuthors.slice(0, 12);
    else if (author) preview.author = author;
    preview.venue = cleanText(first("citation_journal_title", "citation_conference_title", "citation_inbook_title", "citation_publisher", "og:site_name"), 200);
    preview.pdfUrl = absoluteHttps(first("citation_pdf_url"), pageUrl);
    preview.published = cleanText(first("citation_publication_date", "citation_date", "citation_online_date"), 40);
  } else {
    if (author) preview.author = author;
    preview.published = cleanText(first("article:published_time") ?? ld?.published, 40);
  }
  // Drop empty keys so nothing blank is stored.
  return parseStoredPreview(preview) ?? { type: preview.type };
}

/** ISO 8601 duration (PT1H2M3S) → seconds. */
export function isoDurationSeconds(raw: string | undefined): number | undefined {
  const m = raw && /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(raw.trim());
  if (!m) return undefined;
  const s = (+(m[1] ?? 0)) * 86400 + (+(m[2] ?? 0)) * 3600 + (+(m[3] ?? 0)) * 60 + +(m[4] ?? 0);
  return s > 0 ? s : undefined;
}
