import "server-only";
import { isLinkedInHost } from "@/lib/linkedin-url";
import {
  cleanText,
  absoluteHttps,
  githubRepo,
  isoDurationSeconds,
  paperPageUrl,
  parseHtmlPreview,
  parseStoredPreview,
  youtubeVideoId,
  type LinkPreview,
} from "@/lib/link-preview";
import { sourceOfUrl } from "@/lib/source";
import { decodeBody, safeGet, type FetchDeps } from "@/server/safe-fetch";

/**
 * Public metadata for a link being saved (D-037). Sources, in order of preference:
 * - GitHub repositories: the public REST API (api.github.com/repos/…), else the page's meta tags;
 * - YouTube videos: YouTube's oEmbed endpoint (title, channel), the video's own thumbnail, and
 *   the duration from the watch page's metadata when it's there;
 * - papers: Highwire `citation_*` tags (title, authors, journal, PDF), arXiv PDFs via their abstract page;
 * - everything else: Open Graph, Twitter Card, standard meta tags and JSON-LD.
 * LinkedIn is never requested: its links get no preview (they keep their link-derived title).
 * Returns null when nothing could be fetched; the UI then shows the host and title only.
 */

const HTML_TYPES = ["text/html", "application/xhtml+xml"];
const JSON_TYPES = ["application/json"];
const PDF_TYPES = ["application/pdf"];

interface Options {
  deps?: FetchDeps;
}

async function getJson(url: string, opts: Options): Promise<unknown | null> {
  const r = await safeGet(url, { accept: "application/json", types: JSON_TYPES, maxBytes: 256 * 1024, deps: opts.deps });
  if (!r.ok) return null;
  try {
    return JSON.parse(r.body.toString("utf8"));
  } catch {
    return null;
  }
}

async function htmlPreview(url: string, kind: "paper" | "page", opts: Options): Promise<LinkPreview | null> {
  const r = await safeGet(url, {
    accept: "text/html,application/xhtml+xml;q=0.9,application/pdf;q=0.5,*/*;q=0.1",
    types: [...HTML_TYPES, ...PDF_TYPES],
    maxBytes: 768 * 1024,
    deps: opts.deps,
  });
  if (!r.ok) return null;
  if (PDF_TYPES.includes(r.contentType.split(";")[0].trim())) {
    // A bare PDF: we know it's a PDF and nothing else worth claiming.
    return { type: kind === "paper" ? "paper" : "website", isPdf: true, pdfUrl: absoluteHttps(r.url, r.url) };
  }
  return parseHtmlPreview(decodeBody(r.body, r.contentType), r.url, kind);
}

async function githubPreview(url: string, repo: { owner: string; repo: string }, opts: Options): Promise<LinkPreview | null> {
  const data = (await getJson(`https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}`, opts)) as {
    name?: string;
    full_name?: string;
    description?: string | null;
    language?: string | null;
    stargazers_count?: number;
    owner?: { login?: string; avatar_url?: string };
  } | null;
  if (data?.name && data.owner?.login) {
    return parseStoredPreview({
      type: "github",
      title: cleanText(data.full_name ?? `${data.owner.login}/${data.name}`, 300),
      description: cleanText(data.description, 600),
      // The repository page's own social image (its og:image), drawn by GitHub.
      image: `https://opengraph.githubassets.com/1/${encodeURIComponent(data.owner.login)}/${encodeURIComponent(data.name)}`,
      siteName: "GitHub",
      github: {
        owner: data.owner.login,
        repo: data.name,
        language: cleanText(data.language, 60),
        stars: typeof data.stargazers_count === "number" ? data.stargazers_count : undefined,
        avatar: absoluteHttps(data.owner.avatar_url, "https://github.com/"),
      },
    });
  }
  // API unavailable (e.g. its anonymous rate limit): the page's own meta tags still say a lot.
  const page = await htmlPreview(url, "page", opts);
  return page ? { ...page, type: "github", github: { owner: repo.owner, repo: repo.repo } } : null;
}

async function youtubePreview(url: string, id: string, opts: Options): Promise<LinkPreview | null> {
  const watch = `https://www.youtube.com/watch?v=${id}`;
  const [oembed, page] = await Promise.all([
    getJson(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`, opts) as Promise<{ title?: string; author_name?: string } | null>,
    safeGet(watch, { accept: "text/html", types: HTML_TYPES, maxBytes: 1024 * 1024, deps: opts.deps }),
  ]);
  let duration: number | undefined;
  let description: string | undefined;
  if (page.ok) {
    const html = decodeBody(page.body, page.contentType);
    duration = isoDurationSeconds(/<meta[^>]+itemprop=["']duration["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1]);
    const parsed = parseHtmlPreview(html, page.url, "page");
    description = parsed.description;
  }
  // oEmbed answering means the video exists and is public; only then show its thumbnail.
  if (!oembed?.title) return null;
  return parseStoredPreview({
    type: "youtube",
    title: cleanText(oembed.title, 300),
    description,
    image: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
    siteName: "YouTube",
    youtube: { channel: cleanText(oembed.author_name, 160), durationSeconds: duration },
  });
}

/** Fetch a preview for a link. Never throws. */
export async function fetchLinkPreview(url: string, opts: Options = {}): Promise<LinkPreview | null> {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return null;
  }
  if (isLinkedInHost(host)) return null;
  try {
    const source = sourceOfUrl(url);
    const yt = youtubeVideoId(url);
    if (yt) return await youtubePreview(url, yt, opts);
    const repo = githubRepo(url);
    if (repo) return await githubPreview(url, repo, opts);
    if (source === "paper") return await htmlPreview(paperPageUrl(url), "paper", opts);
    return await htmlPreview(url, "page", opts);
  } catch {
    return null;
  }
}

// A short-lived cache, so the popup's preview request and the save that follows it
// fetch the page once. Per server instance; a miss just fetches again.
const TTL_MS = 15 * 60 * 1000;
const MAX_ENTRIES = 300;
const cache = new Map<string, { at: number; value: LinkPreview | null }>();

export function cachedLinkPreview(url: string): { hit: true; value: LinkPreview | null } | { hit: false } {
  const entry = cache.get(url);
  if (!entry || Date.now() - entry.at > TTL_MS) return { hit: false };
  return { hit: true, value: entry.value };
}

/**
 * The preview for a link: from the cache, else fetched if `allowFetch()` agrees (rate limit).
 * `undefined` means "not fetched" (rate-limited), as opposed to null, "nothing found".
 */
export async function getLinkPreview(url: string, allowFetch: () => Promise<boolean>, opts: Options = {}): Promise<LinkPreview | null | undefined> {
  const hit = cachedLinkPreview(url);
  if (hit.hit) return hit.value;
  try {
    if (isLinkedInHost(new URL(url).hostname)) return null;
  } catch {
    return null;
  }
  if (!(await allowFetch())) return undefined;
  const value = await fetchLinkPreview(url, opts);
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
  cache.set(url, { at: Date.now(), value });
  return value;
}
