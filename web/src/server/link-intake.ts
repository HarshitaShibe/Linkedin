import "server-only";
import { parseSaveUrl, suggestAuthor, suggestTitle, type SaveUrlKind } from "@/lib/save-url";
import { resolveShortLink, type ResolveResult } from "@/server/url-resolver";

export type Resolution =
  | { status: "none" }
  | { status: "resolved"; from: string; hops: number }
  | { status: "failed"; message: string };

export interface IntakeLink {
  url: string;
  canonicalKey: string;
  kind: SaveUrlKind;
  host: string;
  isLinkedIn: boolean;
  /** The short link it was resolved from (stored as original_url), or null. */
  originalUrl: string | null;
  resolution: Resolution;
  suggestedTitle: string;
  author: string | null;
  removedParams: string[];
}

export type IntakeResult = { ok: true; value: IntakeLink } | { ok: false; error: string };

interface Options {
  /** Short link the client already resolved `input` from (kept only if it really is a short link). */
  originalUrl?: string | null;
  /** Rate-limit gate, consulted only when a network lookup is needed. */
  allowResolve: () => Promise<boolean>;
  resolve?: (url: string) => Promise<ResolveResult>;
}

/**
 * Validate and normalise a link the user wants to save. Short links are resolved
 * server-side; if that fails, the short link itself can still be saved, with a warning.
 */
export async function intakeLink(input: string, opts: Options): Promise<IntakeResult> {
  const parsed = parseSaveUrl(input);
  if (!parsed.ok) return parsed;
  const p = parsed.value;

  const base = (link: typeof p, originalUrl: string | null, resolution: Resolution): IntakeResult => ({
    ok: true,
    value: {
      url: link.url,
      canonicalKey: link.canonicalKey,
      kind: link.kind,
      host: link.host,
      isLinkedIn: link.isLinkedIn,
      originalUrl,
      resolution,
      suggestedTitle: suggestTitle(link),
      author: suggestAuthor(link),
      removedParams: link.removedParams,
    },
  });

  if (!p.isShortLink) {
    let originalUrl: string | null = null;
    if (opts.originalUrl) {
      const o = parseSaveUrl(opts.originalUrl);
      if (o.ok && o.value.isShortLink && o.value.url !== p.url) originalUrl = o.value.url;
    }
    return base(p, originalUrl, { status: "none" });
  }

  if (!(await opts.allowResolve())) {
    return base(p, null, { status: "failed", message: "Too many links checked in the last minute." });
  }
  const r = await (opts.resolve ?? resolveShortLink)(p.url);
  if (!r.ok) return base(p, null, { status: "failed", message: r.message });

  const final = parseSaveUrl(r.url);
  if (!final.ok) return { ok: false, error: `This short link leads to ${r.url}, which can't be saved. ${final.error}` };
  return base(final.value, p.url, { status: "resolved", from: p.url, hops: r.hops });
}
