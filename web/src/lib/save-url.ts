/**
 * Parsing and normalisation for any link a user saves (LinkedIn posts and links
 * from other websites). Pure string handling: nothing here touches the network.
 *
 * - LinkedIn URLs keep their special handling (post URN as the duplicate key,
 *   non-post LinkedIn pages are refused): see linkedin-url.ts.
 * - Redirect wrappers whose destination is in the URL itself
 *   (linkedin.com/redir/redirect?url=…, google.com/url?q=…) are unwrapped here.
 * - Short links (bit.ly, lnkd.in, t.co, …) are flagged `isShortLink`; their
 *   destination is resolved on the server (server/url-resolver.ts).
 * - Only well-known tracking parameters are removed, so the link keeps working.
 */
import {
  MAX_URL_LENGTH,
  authorHandleFromUrl,
  isLinkedInHost,
  parseLinkedInUrl,
  suggestTitleFromUrl as suggestLinkedInTitle,
  type LinkedInUrlKind,
} from "./linkedin-url";

export { MAX_URL_LENGTH };

export type SaveUrlKind = Exclude<LinkedInUrlKind, "unknown"> | "link";

export interface ParsedSaveUrl {
  /** Clean URL to store and open. */
  url: string;
  /** Stable identity used for duplicate detection. */
  canonicalKey: string;
  kind: SaveUrlKind;
  /** Hostname without a leading "www.". */
  host: string;
  isLinkedIn: boolean;
  /** A URL shortener: the destination is only known after following its redirects (server-side). */
  isShortLink: boolean;
  /** The redirect-wrapper URL this was unwrapped from, if any. */
  unwrappedFrom: string | null;
  /** Tracking parameters that were removed. */
  removedParams: string[];
}

export type SaveUrlResult = { ok: true; value: ParsedSaveUrl } | { ok: false; error: string };

/** Hosts that only redirect somewhere else. Matched without "www.". */
export const SHORTENER_HOSTS: ReadonlySet<string> = new Set([
  "lnkd.in",
  "bit.ly",
  "bitly.com",
  "j.mp",
  "t.co",
  "tinyurl.com",
  "ow.ly",
  "buff.ly",
  "goo.gl",
  "is.gd",
  "v.gd",
  "rebrand.ly",
  "cutt.ly",
  "t.ly",
  "shorturl.at",
  "rb.gy",
  "tiny.cc",
  "s.id",
  "bl.ink",
  "dlvr.it",
  "trib.al",
  "youtu.be",
  "amzn.to",
  "amzn.eu",
  "fb.me",
  "wp.me",
  "spoti.fi",
  "apple.co",
  "aka.ms",
  "msft.it",
  "forms.gle",
  "redd.it",
]);

export function isShortenerHost(hostname: string): boolean {
  return SHORTENER_HOSTS.has(stripWww(hostname.toLowerCase()));
}

// Query parameters that only carry tracking information, safe to drop anywhere.
const TRACKING_PARAMS = new Set([
  "fbclid", "gclid", "gclsrc", "dclid", "gbraid", "wbraid", "msclkid", "yclid", "twclid", "ttclid",
  "mc_cid", "mc_eid", "igshid", "_hsenc", "_hsmi", "__hstc", "__hssc", "__hsfp", "hsctatracking",
  "mkt_tok", "li_fat_id", "vero_id", "vero_conv", "oly_anon_id", "oly_enc_id", "_openstat",
  "wickedid", "rb_clickid", "srsltid", "s_kwcid", "_gl", "epik",
]);
// Share-tracking parameters that are safe to drop only on these sites.
const SITE_TRACKING_PARAMS: [RegExp, Set<string>][] = [
  [/(^|\.)(youtube\.com|youtu\.be)$/, new Set(["si", "feature", "pp"])],
  [/(^|\.)(x\.com|twitter\.com)$/, new Set(["s", "t", "ref_src", "ref_url"])],
  [/(^|\.)instagram\.com$/, new Set(["igsh", "img_index"])],
  [/(^|\.)spotify\.com$/, new Set(["si", "context", "nd"])],
  [/(^|\.)reddit\.com$/, new Set(["share_id", "rdt"])],
];

function isTrackingParam(key: string, host: string): boolean {
  const k = key.toLowerCase();
  if (k.startsWith("utm_") || TRACKING_PARAMS.has(k)) return true;
  return SITE_TRACKING_PARAMS.some(([re, keys]) => re.test(host) && keys.has(k));
}

// Redirect wrappers that carry their destination in a query parameter.
const WRAPPERS: { host: RegExp; path: RegExp; param: string[] }[] = [
  { host: /(^|\.)linkedin\.com$/, path: /^\/(redir\/[^/]+|safety\/go)\/?$/, param: ["url"] },
  { host: /^(www\.)?google\.[a-z.]+$/, path: /^\/url\/?$/, param: ["q", "url"] },
  { host: /^(l|lm)\.facebook\.com$/, path: /^\/l\.php$/, param: ["u"] },
  { host: /^l\.instagram\.com$/, path: /^\/?$/, param: ["u"] },
  { host: /^(www\.)?youtube\.com$/, path: /^\/redirect\/?$/, param: ["q"] },
];

function stripWww(host: string): string {
  return host.startsWith("www.") ? host.slice(4) : host;
}

const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

/** Hosts that can't be a public website: no dot, local TLDs, private/loopback IP literals. */
export function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host.includes(":")) {
    // IPv6 literal: loopback, unspecified, unique-local, link-local, IPv4-mapped.
    return /^(::1?|f[cd][0-9a-f]{0,2}:.*|fe[89ab][0-9a-f]?:.*|::ffff:.*)$/.test(host);
  }
  const m = host.match(IPV4);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  return !host.includes(".") || /\.(local|localhost|internal|lan|home\.arpa)$/.test(host);
}

function toUrl(raw: string): URL | null {
  try {
    // Accept "example.com/…" without a scheme.
    return new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
}

/** Duplicate key for a non-LinkedIn link: host (no www) + path (no trailing slash) + sorted query. */
function linkKey(u: URL): string {
  const host = stripWww(u.hostname);
  const path = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, "") : "";
  const params = [...u.searchParams].sort(([a, av], [b, bv]) => (a === b ? av.localeCompare(bv) : a.localeCompare(b)));
  const query = params.length ? `?${new URLSearchParams(params).toString()}` : "";
  // Fragments are usually in-page anchors; "#/" and "#!" are app routes and do identify the page.
  const fragment = /^#[/!]/.test(u.hash) ? u.hash : "";
  return `link:${host}${path}${query}${fragment}`;
}

export function parseSaveUrl(input: string, depth = 0): SaveUrlResult {
  const raw = String(input ?? "").trim();
  if (!raw) return { ok: false, error: "Paste a link." };
  if (raw.length > MAX_URL_LENGTH) return { ok: false, error: "That link is too long." };
  if (/\s/.test(raw)) return { ok: false, error: "That doesn't look like a valid link." };

  const u = toUrl(raw);
  if (!u) return { ok: false, error: "That doesn't look like a valid link." };
  if (u.protocol !== "https:" && u.protocol !== "http:") {
    return { ok: false, error: "Only web links (http:// or https://) can be saved." };
  }
  if (u.username || u.password || !u.hostname) return { ok: false, error: "That doesn't look like a valid link." };
  if (isLocalHostname(u.hostname)) return { ok: false, error: "Links to local or private addresses can't be saved." };

  // Unwrap redirect wrappers (no network: the destination is in the URL).
  const wrapper = WRAPPERS.find((w) => w.host.test(u.hostname) && w.path.test(u.pathname));
  if (wrapper) {
    const target = wrapper.param.map((p) => u.searchParams.get(p)).find(Boolean);
    if (target && depth < 3) {
      const inner = parseSaveUrl(target, depth + 1);
      if (!inner.ok) return inner;
      return { ok: true, value: { ...inner.value, unwrappedFrom: inner.value.unwrappedFrom ?? u.toString() } };
    }
  }

  const host = stripWww(u.hostname);
  if (isLinkedInHost(u.hostname)) {
    const li = parseLinkedInUrl(u.toString());
    if (!li.ok) return li;
    const kind = li.value.kind === "unknown" ? "post" : li.value.kind;
    return {
      ok: true,
      value: { url: li.value.url, canonicalKey: li.value.canonicalKey, kind, host, isLinkedIn: true, isShortLink: false, unwrappedFrom: null, removedParams: [] },
    };
  }

  // Embedded YouTube players → the normal watch page (same video, same duplicate key).
  const embed = /^(www\.)?youtube(-nocookie)?\.com$/.test(u.hostname) ? u.pathname.match(/^\/embed\/([A-Za-z0-9_-]{6,20})\/?$/) : null;
  if (embed) {
    const start = u.searchParams.get("start");
    return parseSaveUrl(`https://www.youtube.com/watch?v=${embed[1]}${start && /^\d+$/.test(start) ? `&t=${start}` : ""}`, depth + 1);
  }

  const removedParams: string[] = [];
  for (const key of [...new Set(u.searchParams.keys())]) {
    if (isTrackingParam(key, host)) {
      removedParams.push(key);
      u.searchParams.delete(key);
    }
  }
  const isShortLink = isShortenerHost(u.hostname);
  return {
    ok: true,
    value: { url: u.toString(), canonicalKey: linkKey(u), kind: "link", host, isLinkedIn: false, isShortLink, unwrappedFrom: null, removedParams },
  };
}

const FILE_EXT = /\.(html?|php|aspx?|jsp|cfm|shtml)$/i;
// Numbers, hex/UUID ids and long random tokens make poor titles.
const isIdLike = (s: string) => /^\d+$/.test(s) || /^[0-9a-f-]{8,}$/i.test(s) || (/^[A-Za-z0-9]{12,}$/.test(s) && /\d/.test(s));

/** A title suggestion from the URL alone (no network). */
export function suggestTitle(parsed: Pick<ParsedSaveUrl, "url" | "isLinkedIn" | "isShortLink" | "host">): string {
  if (parsed.isLinkedIn) return suggestLinkedInTitle(parsed.url);
  if (parsed.isShortLink) return "";
  try {
    const segs = new URL(parsed.url).pathname.split("/").filter(Boolean);
    for (let i = segs.length - 1; i >= 0 && i >= segs.length - 2; i--) {
      let seg = segs[i];
      try {
        seg = decodeURIComponent(seg);
      } catch {
        /* keep encoded */
      }
      seg = seg.replace(FILE_EXT, "");
      if (!seg || isIdLike(seg)) continue;
      const words = seg.replace(/[-_+]+/g, " ").trim();
      if ((words.match(/\p{L}/gu)?.length ?? 0) < 3) continue;
      return (words.charAt(0).toUpperCase() + words.slice(1)).slice(0, 200);
    }
  } catch {
    /* fall through */
  }
  return parsed.host.slice(0, 200);
}

export function suggestAuthor(parsed: Pick<ParsedSaveUrl, "url" | "isLinkedIn">): string | null {
  return parsed.isLinkedIn ? authorHandleFromUrl(parsed.url) : null;
}

/** Display host ("github.com") and whether it's a LinkedIn link, for UI labels. Never throws. */
export function linkInfo(url: string): { host: string; isLinkedIn: boolean } {
  try {
    const { hostname } = new URL(url);
    return { host: stripWww(hostname), isLinkedIn: isLinkedInHost(hostname) };
  } catch {
    return { host: "", isLinkedIn: false };
  }
}
