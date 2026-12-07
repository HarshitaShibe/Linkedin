/**
 * What kind of source a saved link points to, from its host alone (no network).
 * Used for the source badge on cards and the Library's source filter.
 *
 * The same rules run in Postgres as public.link_source() (migration
 * 20261215000001_post_source.sql), which fills saved_posts.source for filtering.
 * Keep the two lists in step; the integration test "post source" checks they agree.
 */
export const SOURCES = ["linkedin", "article", "paper", "github", "youtube"] as const;
export type Source = (typeof SOURCES)[number];

export const SOURCE_LABELS: Record<Source, string> = {
  linkedin: "LinkedIn",
  article: "Articles & links",
  paper: "Papers",
  github: "GitHub",
  youtube: "YouTube",
};

/** Short label for a badge on one item. */
export const SOURCE_BADGE: Record<Source, string> = {
  linkedin: "LinkedIn",
  article: "Link",
  paper: "Paper",
  github: "GitHub",
  youtube: "YouTube",
};

/** Research hosts; a link on the host or any subdomain counts as a paper. */
export const PAPER_HOSTS = [
  "arxiv.org",
  "doi.org",
  "ieeexplore.ieee.org",
  "link.springer.com",
  "dl.acm.org",
  "sciencedirect.com",
  "nature.com",
  "science.org",
  "researchgate.net",
  "semanticscholar.org",
  "ncbi.nlm.nih.gov",
  "openreview.net",
  "aclanthology.org",
  "proceedings.neurips.cc",
  "proceedings.mlr.press",
  "biorxiv.org",
  "medrxiv.org",
  "ssrn.com",
  "jstor.org",
  "onlinelibrary.wiley.com",
  "tandfonline.com",
  "mdpi.com",
  "frontiersin.org",
  "plos.org",
  "scholar.google.com",
] as const;

const matches = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

export function sourceOfHost(rawHost: string): Source {
  const host = rawHost.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
  if (matches(host, "linkedin.com")) return "linkedin";
  if (matches(host, "youtube.com") || host === "youtu.be") return "youtube";
  if (matches(host, "github.com")) return "github";
  if (PAPER_HOSTS.some((d) => matches(host, d))) return "paper";
  return "article";
}

export function sourceOfUrl(url: string): Source {
  try {
    return sourceOfHost(new URL(url).hostname);
  } catch {
    return "article";
  }
}

export function isSource(v: unknown): v is Source {
  return typeof v === "string" && (SOURCES as readonly string[]).includes(v);
}
