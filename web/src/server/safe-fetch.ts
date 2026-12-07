import "server-only";
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";
import type { Readable } from "node:stream";
import { isLinkedInHost } from "@/lib/linkedin-url";
import { isLocalHostname } from "@/lib/save-url";
import { isBlockedAddress, type LookupAddress } from "@/server/url-resolver";

/**
 * GET a public web page or API response for link previews (D-037), with the same
 * SSRF rules as the short-link resolver (url-resolver.ts):
 * - http/https on default ports only, no user:pass@, no local hostnames;
 * - every hop's addresses must all be public, and the connection is pinned to the checked one;
 * - LinkedIn is never requested, not even through a redirect;
 * - at most MAX_HOPS redirects, per-hop and total timeouts;
 * - the body is read only up to `maxBytes` (after decompression), only for allowed
 *   content types, and never executed; no cookies are sent or kept.
 */

export const MAX_HOPS = 5;
const USER_AGENT = "Mozilla/5.0 (compatible; PostshelfPreview/1.0; +https://postshelf.app/privacy)";

export interface RawResponse {
  status: number;
  location: string | null;
  contentType: string;
  body: Buffer;
}

export interface FetchDeps {
  lookup(hostname: string): Promise<LookupAddress[]>;
  request(url: URL, address: LookupAddress, opts: { signal: AbortSignal; accept: string; maxBytes: number; wantBody: (contentType: string) => boolean }): Promise<RawResponse>;
}

export type SafeGetResult =
  | { ok: true; url: string; status: number; contentType: string; body: Buffer }
  | { ok: false; reason: "invalid" | "blocked" | "linkedin" | "redirects" | "timeout" | "unreachable" | "http_error" | "type" };

function decoder(encoding: string | undefined, res: Readable): Readable {
  switch ((encoding ?? "").trim().toLowerCase()) {
    case "gzip":
    case "x-gzip":
      return res.pipe(zlib.createGunzip());
    case "deflate":
      return res.pipe(zlib.createInflate());
    case "br":
      return res.pipe(zlib.createBrotliDecompress());
    default:
      return res;
  }
}

const defaultDeps: FetchDeps = {
  async lookup(hostname) {
    return dns.promises.lookup(hostname, { all: true, verbatim: true });
  },
  request(url, address, { signal, accept, maxBytes, wantBody }) {
    return new Promise((resolve, reject) => {
      const mod = url.protocol === "https:" ? https : http;
      const req = mod.request(
        {
          protocol: url.protocol,
          hostname: url.hostname,
          port: url.port || undefined,
          path: `${url.pathname}${url.search}`,
          method: "GET",
          agent: false,
          signal,
          maxHeaderSize: 32 * 1024,
          headers: { "user-agent": USER_AGENT, accept, "accept-encoding": "gzip, deflate, br", "accept-language": "en" },
          servername: net.isIP(url.hostname) ? undefined : url.hostname,
          lookup: ((_host: string, options: { all?: boolean }, cb: (...args: unknown[]) => void) =>
            options?.all ? cb(null, [address]) : cb(null, address.address, address.family)) as never,
        },
        (res) => {
          const status = res.statusCode ?? 0;
          const location = typeof res.headers.location === "string" ? res.headers.location : null;
          const contentType = String(res.headers["content-type"] ?? "").toLowerCase();
          if (status < 200 || status >= 300 || !wantBody(contentType)) {
            res.destroy();
            return resolve({ status, location, contentType, body: Buffer.alloc(0) });
          }
          const chunks: Buffer[] = [];
          let size = 0;
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            res.destroy();
            resolve({ status, location, contentType, body: Buffer.concat(chunks).subarray(0, maxBytes) });
          };
          const stream = decoder(res.headers["content-encoding"] as string | undefined, res);
          stream.on("data", (chunk: Buffer) => {
            chunks.push(chunk);
            size += chunk.length;
            if (size >= maxBytes) finish();
          });
          stream.on("end", finish);
          // A truncated or broken compressed stream: keep what was decoded so far.
          stream.on("error", finish);
          res.on("error", finish);
        },
      );
      req.on("error", reject);
      req.end();
    });
  },
};

function withDeadline<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

const isTimeout = (err: unknown) =>
  err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError" || (err as { code?: string }).code === "ABORT_ERR");

export interface SafeGetOptions {
  accept: string;
  /** Content types whose body is read (prefix match on the media type). */
  types: string[];
  maxBytes: number;
  hopTimeoutMs?: number;
  totalTimeoutMs?: number;
  deps?: FetchDeps;
}

export async function safeGet(start: string, opts: SafeGetOptions): Promise<SafeGetResult> {
  const deps = opts.deps ?? defaultDeps;
  const deadline = AbortSignal.timeout(opts.totalTimeoutMs ?? 6000);
  const wantBody = (ct: string) => opts.types.some((t) => ct.split(";")[0].trim() === t);
  let current: URL;
  try {
    current = new URL(start);
  } catch {
    return { ok: false, reason: "invalid" };
  }
  const seen = new Set<string>();
  for (let hops = 0; ; hops++) {
    if (current.protocol !== "https:" && current.protocol !== "http:") return { ok: false, reason: "invalid" };
    if (current.username || current.password) return { ok: false, reason: "invalid" };
    if (isLocalHostname(current.hostname)) return { ok: false, reason: "blocked" };
    if (isLinkedInHost(current.hostname)) return { ok: false, reason: "linkedin" };
    if (current.port && current.port !== "80" && current.port !== "443") return { ok: false, reason: "blocked" };
    seen.add(current.href);

    let addresses: LookupAddress[];
    try {
      addresses = await withDeadline(deps.lookup(current.hostname), deadline);
    } catch (err) {
      return { ok: false, reason: isTimeout(err) ? "timeout" : "unreachable" };
    }
    if (!addresses.length) return { ok: false, reason: "unreachable" };
    if (addresses.some((a) => isBlockedAddress(a.address))) return { ok: false, reason: "blocked" };

    let res: RawResponse;
    try {
      const signal = AbortSignal.any([deadline, AbortSignal.timeout(opts.hopTimeoutMs ?? 4000)]);
      res = await withDeadline(deps.request(current, addresses[0], { signal, accept: opts.accept, maxBytes: opts.maxBytes, wantBody }), signal);
    } catch (err) {
      return { ok: false, reason: isTimeout(err) ? "timeout" : "unreachable" };
    }

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      if (!res.location || hops >= MAX_HOPS) return { ok: false, reason: "redirects" };
      let next: URL;
      try {
        next = new URL(res.location, current);
      } catch {
        return { ok: false, reason: "invalid" };
      }
      if (seen.has(next.href)) return { ok: false, reason: "redirects" };
      current = next;
      continue;
    }
    if (res.status < 200 || res.status >= 300) return { ok: false, reason: "http_error" };
    if (!wantBody(res.contentType)) return { ok: false, reason: "type" };
    return { ok: true, url: current.toString(), status: res.status, contentType: res.contentType, body: res.body };
  }
}

/** Decode a body using the charset from Content-Type or a <meta charset>, falling back to UTF-8. */
export function decodeBody(body: Buffer, contentType: string): string {
  const fromHeader = /charset=["']?([\w-]+)/i.exec(contentType)?.[1];
  const fromMeta = /<meta[^>]+charset=["']?([\w-]+)/i.exec(body.subarray(0, 2048).toString("latin1"))?.[1];
  for (const label of [fromHeader, fromMeta, "utf-8"]) {
    if (!label) continue;
    try {
      return new TextDecoder(label).decode(body);
    } catch {
      /* unknown label: try the next */
    }
  }
  return body.toString("utf8");
}
