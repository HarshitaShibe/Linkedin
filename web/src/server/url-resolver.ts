import "server-only";
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { isLinkedInHost } from "@/lib/linkedin-url";
import { isLocalHostname, isShortenerHost } from "@/lib/save-url";

/**
 * Follows a short link's redirects (bit.ly → …) on the server to find where it leads.
 *
 * Safety (SSRF):
 * - Only http/https, only default ports (80/443), no user:pass@.
 * - Every hop's hostname is resolved and *all* its addresses must be public;
 *   the connection is then pinned to the checked address (no DNS rebinding).
 * - Loopback, private, link-local (incl. cloud metadata 169.254.169.254),
 *   CGNAT, multicast, reserved and documentation ranges are refused, for IPv4 and IPv6.
 * - At most MAX_HOPS redirects, a per-hop and a total timeout.
 * - Only the status line and Location header are used; the body is never read,
 *   so nothing from the page is downloaded or executed. No cookies are sent.
 * - We only request URL-shortener hosts. Once a redirect leaves them, that URL is
 *   the destination and is NOT requested — in particular LinkedIn is never requested.
 */

export const MAX_HOPS = 5;
const HOP_TIMEOUT_MS = 4000;
const TOTAL_TIMEOUT_MS = 8000;
const USER_AGENT = "Mozilla/5.0 (compatible; PostshelfLinkResolver/1.0)";

const blockList = new net.BlockList();
for (const [addr, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blockList.addSubnet(addr, prefix, "ipv4");
for (const [addr, prefix] of [
  // IPv4-mapped (::ffff:a.b.c.d) addresses are checked against the IPv4 rules by BlockList itself.
  ["::", 128], ["::1", 128], ["64:ff9b::", 96], ["64:ff9b:1::", 48], ["100::", 64],
  ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["fc00::", 7], ["fe80::", 10], ["fec0::", 10], ["ff00::", 8],
] as const) blockList.addSubnet(addr, prefix, "ipv6");

/** True for anything that isn't a public unicast address (and for non-IPs). */
export function isBlockedAddress(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 0) return true;
  return blockList.check(ip, family === 4 ? "ipv4" : "ipv6");
}

export interface LookupAddress {
  address: string;
  family: number;
}
export interface HopResponse {
  status: number;
  location: string | null;
}
/** Network access, injectable for tests. */
export interface ResolverDeps {
  lookup(hostname: string): Promise<LookupAddress[]>;
  request(url: URL, address: LookupAddress, signal: AbortSignal): Promise<HopResponse>;
}

export type ResolveFailure =
  | "blocked"
  | "invalid_redirect"
  | "too_many_redirects"
  | "loop"
  | "timeout"
  | "unreachable"
  | "http_error"
  | "no_redirect";

export type ResolveResult =
  | { ok: true; url: string; hops: number }
  | { ok: false; reason: ResolveFailure; message: string; hops: number };

const MESSAGES: Record<ResolveFailure, string> = {
  blocked: "It points to a private or internal address, so it wasn't followed.",
  invalid_redirect: "It redirects to an invalid address.",
  too_many_redirects: `It redirects more than ${MAX_HOPS} times.`,
  loop: "It redirects in a loop.",
  timeout: "Its site took too long to respond.",
  unreachable: "Its site couldn't be reached.",
  http_error: "Its site returned an error, so the link may have expired.",
  no_redirect: "It didn't redirect anywhere we could check.",
};

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

const defaultDeps: ResolverDeps = {
  async lookup(hostname) {
    return dns.promises.lookup(hostname, { all: true, verbatim: true });
  },
  request(url, address, signal) {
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
          maxHeaderSize: 16 * 1024,
          headers: { "user-agent": USER_AGENT, accept: "text/html,*/*;q=0.8", "accept-encoding": "identity" },
          servername: net.isIP(url.hostname) ? undefined : url.hostname,
          // Connect only to the address we already checked.
          lookup: ((_host: string, options: { all?: boolean }, cb: (...args: unknown[]) => void) =>
            options?.all ? cb(null, [address]) : cb(null, address.address, address.family)) as never,
        },
        (res) => {
          const location = typeof res.headers.location === "string" ? res.headers.location : null;
          const status = res.statusCode ?? 0;
          res.destroy(); // never read the body
          resolve({ status, location });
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

const fail = (reason: ResolveFailure, hops: number, status?: number): ResolveResult => ({
  ok: false,
  reason,
  hops,
  message: status ? `${MESSAGES[reason]} (HTTP ${status})` : MESSAGES[reason],
});

const isTimeout = (err: unknown) =>
  err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError" || (err as { code?: string }).code === "ABORT_ERR");

export async function resolveShortLink(
  start: string,
  deps: ResolverDeps = defaultDeps,
  { hopTimeoutMs = HOP_TIMEOUT_MS, totalTimeoutMs = TOTAL_TIMEOUT_MS } = {},
): Promise<ResolveResult> {
  const deadline = AbortSignal.timeout(totalTimeoutMs);
  let current: URL;
  try {
    current = new URL(start);
  } catch {
    return fail("invalid_redirect", 0);
  }
  const seen = new Set<string>();
  let hops = 0;

  for (;;) {
    if (current.protocol !== "https:" && current.protocol !== "http:") return fail("invalid_redirect", hops);
    if (current.username || current.password) return fail("invalid_redirect", hops);
    if (isLocalHostname(current.hostname)) return fail("blocked", hops);
    // Left the shorteners: this is the destination. Don't request it.
    if (hops > 0 && (!isShortenerHost(current.hostname) || isLinkedInHost(current.hostname))) {
      return { ok: true, url: current.toString(), hops };
    }
    if (current.port && current.port !== "80" && current.port !== "443") return fail("blocked", hops);
    seen.add(current.href);

    let addresses: LookupAddress[];
    try {
      addresses = await withDeadline(deps.lookup(current.hostname), deadline);
    } catch (err) {
      return fail(isTimeout(err) ? "timeout" : "unreachable", hops);
    }
    if (!addresses.length) return fail("unreachable", hops);
    if (addresses.some((a) => isBlockedAddress(a.address))) return fail("blocked", hops);

    let hop: HopResponse;
    try {
      const signal = AbortSignal.any([deadline, AbortSignal.timeout(hopTimeoutMs)]);
      hop = await withDeadline(deps.request(current, addresses[0], signal), signal);
    } catch (err) {
      return fail(isTimeout(err) ? "timeout" : "unreachable", hops);
    }

    if (REDIRECT_STATUSES.has(hop.status)) {
      if (!hop.location) return fail("invalid_redirect", hops);
      let next: URL;
      try {
        next = new URL(hop.location, current);
      } catch {
        return fail("invalid_redirect", hops);
      }
      if (seen.has(next.href)) return fail("loop", hops);
      if (hops >= MAX_HOPS) return fail("too_many_redirects", hops);
      hops++;
      current = next;
      continue;
    }
    if (hop.status >= 400) return fail("http_error", hops, hop.status);
    return fail("no_redirect", hops);
  }
}
