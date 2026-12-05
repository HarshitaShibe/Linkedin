// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { isBlockedAddress, resolveShortLink, MAX_HOPS } = await import("./url-resolver");
type Deps = import("./url-resolver").ResolverDeps;

const PUBLIC = [{ address: "93.184.216.34", family: 4 }];

/** Fake network: `routes` maps a URL to [status, location]; DNS answers from `dns` (default: public). */
function fakeNet(routes: Record<string, [number, string | null]>, dns: Record<string, { address: string; family: number }[]> = {}) {
  const requested: string[] = [];
  const deps: Deps = {
    lookup: vi.fn(async (host: string) => dns[host] ?? PUBLIC),
    request: vi.fn(async (url: URL) => {
      requested.push(url.toString());
      const r = routes[url.toString()];
      if (!r) throw Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
      return { status: r[0], location: r[1] };
    }),
  };
  return { deps, requested };
}

describe("isBlockedAddress", () => {
  it("blocks loopback, private, link-local/metadata, CGNAT, multicast and reserved ranges", () => {
    for (const ip of [
      "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1",
      "0.0.0.0", "224.0.0.1", "255.255.255.255", "192.0.2.1", "198.18.0.1",
      "::1", "::", "fd00:ec2::254", "fc00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1",
      "64:ff9b::7f00:1", "2002:7f00:1::1", "2001:db8::1", "ff02::1", "not-an-ip",
    ]) {
      expect(isBlockedAddress(ip), ip).toBe(true);
    }
  });
  it("allows public unicast addresses", () => {
    for (const ip of ["8.8.8.8", "93.184.216.34", "172.15.0.1", "2606:4700:4700::1111", "2a00:1450:4001:80b::200e"]) {
      expect(isBlockedAddress(ip), ip).toBe(false);
    }
  });
});

describe("resolveShortLink", () => {
  it("follows a short link to its destination without requesting the destination", async () => {
    const post = "https://www.linkedin.com/feed/update/urn:li:activity:7123456789012345678/";
    const { deps, requested } = fakeNet({ "https://lnkd.in/gAbC": [301, post] });
    expect(await resolveShortLink("https://lnkd.in/gAbC", deps)).toEqual({ ok: true, url: post, hops: 1 });
    expect(requested).toEqual(["https://lnkd.in/gAbC"]); // LinkedIn itself is never requested
  });

  it("follows chains through several shorteners and relative redirects", async () => {
    const { deps, requested } = fakeNet({
      "https://t.co/x": [302, "https://bit.ly/y"],
      "https://bit.ly/y": [307, "/z"],
      "https://bit.ly/z": [308, "https://example.com/article?id=1"],
    });
    const r = await resolveShortLink("https://t.co/x", deps);
    expect(r).toEqual({ ok: true, url: "https://example.com/article?id=1", hops: 3 });
    expect(requested).toHaveLength(3);
  });

  it("refuses short links whose DNS points at private or metadata addresses", async () => {
    for (const address of ["127.0.0.1", "10.0.0.5", "169.254.169.254", "::1", "fd00:ec2::254"]) {
      const { deps, requested } = fakeNet({}, { "bit.ly": [{ address, family: address.includes(":") ? 6 : 4 }] });
      const r = await resolveShortLink("https://bit.ly/a", deps);
      expect(r, address).toMatchObject({ ok: false, reason: "blocked" });
      expect(requested).toEqual([]);
    }
    // One private address among public ones is enough to refuse.
    const mixed = fakeNet({}, { "bit.ly": [...PUBLIC, { address: "10.0.0.1", family: 4 }] });
    expect(await resolveShortLink("https://bit.ly/a", mixed.deps)).toMatchObject({ ok: false, reason: "blocked" });
  });

  it("validates every redirect target, not just the first URL", async () => {
    const meta = fakeNet({ "https://bit.ly/a": [302, "http://169.254.169.254/latest/meta-data/"] });
    expect(await resolveShortLink("https://bit.ly/a", meta.deps)).toMatchObject({ ok: false, reason: "blocked" });

    const local = fakeNet({ "https://bit.ly/a": [302, "http://localhost:8080/admin"] });
    expect(await resolveShortLink("https://bit.ly/a", local.deps)).toMatchObject({ ok: false, reason: "blocked" });

    const rebind = fakeNet({ "https://bit.ly/a": [302, "https://tinyurl.com/b"] }, { "tinyurl.com": [{ address: "192.168.0.10", family: 4 }] });
    expect(await resolveShortLink("https://bit.ly/a", rebind.deps)).toMatchObject({ ok: false, reason: "blocked" });
    expect(rebind.requested).toEqual(["https://bit.ly/a"]);

    const js = fakeNet({ "https://bit.ly/a": [302, "javascript:alert(1)"] });
    expect(await resolveShortLink("https://bit.ly/a", js.deps)).toMatchObject({ ok: false, reason: "invalid_redirect" });

    const file = fakeNet({ "https://bit.ly/a": [302, "file:///etc/passwd"] });
    expect(await resolveShortLink("https://bit.ly/a", file.deps)).toMatchObject({ ok: false, reason: "invalid_redirect" });

    const port = fakeNet({ "https://bit.ly/a": [302, "https://tinyurl.com:8443/x"] });
    expect(await resolveShortLink("https://bit.ly/a", port.deps)).toMatchObject({ ok: false, reason: "blocked" });
  });

  it("detects loops and too many redirects", async () => {
    const loop = fakeNet({ "https://bit.ly/a": [301, "https://bit.ly/b"], "https://bit.ly/b": [301, "https://bit.ly/a"] });
    expect(await resolveShortLink("https://bit.ly/a", loop.deps)).toMatchObject({ ok: false, reason: "loop" });

    const routes: Record<string, [number, string]> = {};
    for (let i = 0; i <= MAX_HOPS + 2; i++) routes[`https://bit.ly/${i}`] = [302, `https://bit.ly/${i + 1}`];
    const many = fakeNet(routes);
    expect(await resolveShortLink("https://bit.ly/0", many.deps)).toMatchObject({ ok: false, reason: "too_many_redirects" });
    expect(many.requested.length).toBe(MAX_HOPS + 1);
  });

  it("reports dead links, non-redirects, unreachable hosts and timeouts", async () => {
    const dead = fakeNet({ "https://bit.ly/a": [404, null] });
    const r = await resolveShortLink("https://bit.ly/a", dead.deps);
    expect(r).toMatchObject({ ok: false, reason: "http_error" });
    expect(!r.ok && r.message).toMatch(/HTTP 404/);

    const page = fakeNet({ "https://lnkd.in/a": [200, null] });
    expect(await resolveShortLink("https://lnkd.in/a", page.deps)).toMatchObject({ ok: false, reason: "no_redirect" });

    const noLocation = fakeNet({ "https://bit.ly/a": [302, null] });
    expect(await resolveShortLink("https://bit.ly/a", noLocation.deps)).toMatchObject({ ok: false, reason: "invalid_redirect" });

    const refused = fakeNet({});
    expect(await resolveShortLink("https://bit.ly/a", refused.deps)).toMatchObject({ ok: false, reason: "unreachable" });

    const nxdomain: Deps = { lookup: async () => Promise.reject(Object.assign(new Error("ENOTFOUND"), { code: "ENOTFOUND" })), request: vi.fn() };
    expect(await resolveShortLink("https://bit.ly/a", nxdomain)).toMatchObject({ ok: false, reason: "unreachable" });

    const hang: Deps = { lookup: async () => PUBLIC, request: () => new Promise(() => {}) };
    const t0 = Date.now();
    expect(await resolveShortLink("https://bit.ly/a", hang, { hopTimeoutMs: 50, totalTimeoutMs: 200 })).toMatchObject({ ok: false, reason: "timeout" });
    expect(Date.now() - t0).toBeLessThan(1000);

    const slowDns: Deps = { lookup: () => new Promise(() => {}), request: vi.fn() };
    expect(await resolveShortLink("https://bit.ly/a", slowDns, { hopTimeoutMs: 50, totalTimeoutMs: 100 })).toMatchObject({ ok: false, reason: "timeout" });
  });
});
