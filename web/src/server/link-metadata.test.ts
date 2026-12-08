// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { safeGet } = await import("./safe-fetch");
const { fetchLinkPreview } = await import("./link-metadata");
type Deps = import("./safe-fetch").FetchDeps;

const PUBLIC = [{ address: "93.184.216.34", family: 4 }];
type Route = { status?: number; type?: string; body?: string; location?: string };

/** Fake network: `routes` maps a URL to a response; DNS answers from `dns` (default: public). */
function fakeNet(routes: Record<string, Route>, dns: Record<string, { address: string; family: number }[]> = {}) {
  const requested: string[] = [];
  const deps: Deps = {
    lookup: vi.fn(async (host: string) => dns[host] ?? PUBLIC),
    request: vi.fn(async (url: URL, _addr, { maxBytes, wantBody }) => {
      requested.push(url.toString());
      const r = routes[url.toString()];
      if (!r) throw Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" });
      const contentType = r.type ?? "text/html; charset=utf-8";
      const status = r.status ?? 200;
      const body = status === 200 && wantBody(contentType) ? Buffer.from(r.body ?? "").subarray(0, maxBytes) : Buffer.alloc(0);
      return { status, location: r.location ?? null, contentType, body };
    }),
  };
  return { deps, requested };
}

const html = (meta: string) => `<html><head>${meta}</head><body></body></html>`;
const opts = { accept: "text/html", types: ["text/html"], maxBytes: 1000 };

describe("safeGet (SSRF rules)", () => {
  it("refuses local names, private addresses and non-default ports without connecting", async () => {
    const { deps, requested } = fakeNet({}, { "intranet.example": [{ address: "10.0.0.5", family: 4 }] });
    expect(await safeGet("http://localhost/", { ...opts, deps })).toEqual({ ok: false, reason: "blocked" });
    expect(await safeGet("http://intranet.example/", { ...opts, deps })).toEqual({ ok: false, reason: "blocked" });
    expect(await safeGet("https://example.com:8443/", { ...opts, deps })).toEqual({ ok: false, reason: "blocked" });
    expect(await safeGet("https://user:pw@example.com/", { ...opts, deps })).toEqual({ ok: false, reason: "invalid" });
    expect(await safeGet("ftp://example.com/", { ...opts, deps })).toEqual({ ok: false, reason: "invalid" });
    expect(requested).toEqual([]);
  });

  it("never requests LinkedIn, even through a redirect", async () => {
    const { deps, requested } = fakeNet({ "https://short.example/x": { status: 302, location: "https://www.linkedin.com/posts/x" } });
    expect(await safeGet("https://www.linkedin.com/feed/", { ...opts, deps })).toEqual({ ok: false, reason: "linkedin" });
    expect(await safeGet("https://short.example/x", { ...opts, deps })).toEqual({ ok: false, reason: "linkedin" });
    expect(requested).toEqual(["https://short.example/x"]);
  });

  it("checks every redirect hop and stops loops and long chains", async () => {
    const { deps } = fakeNet(
      {
        "https://a.example/": { status: 301, location: "https://evil.example/" },
        "https://loop.example/": { status: 302, location: "/" },
        ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`https://chain.example/${i}`, { status: 302, location: `/${i + 1}` }])),
      },
      { "evil.example": [{ address: "169.254.169.254", family: 4 }] },
    );
    expect(await safeGet("https://a.example/", { ...opts, deps })).toEqual({ ok: false, reason: "blocked" });
    expect(await safeGet("https://loop.example/", { ...opts, deps })).toEqual({ ok: false, reason: "redirects" });
    expect(await safeGet("https://chain.example/0", { ...opts, deps })).toEqual({ ok: false, reason: "redirects" });
  });

  it("reads only allowed content types, up to the byte cap", async () => {
    const { deps } = fakeNet({
      "https://ok.example/": { body: "x".repeat(5000) },
      "https://img.example/": { type: "image/png", body: "binary" },
      "https://gone.example/": { status: 404 },
    });
    const ok = await safeGet("https://ok.example/", { ...opts, deps });
    expect(ok.ok && ok.body.length).toBe(1000);
    expect(await safeGet("https://img.example/", { ...opts, deps })).toEqual({ ok: false, reason: "type" });
    expect(await safeGet("https://gone.example/", { ...opts, deps })).toEqual({ ok: false, reason: "http_error" });
  });
});

describe("fetchLinkPreview", () => {
  it("GitHub: the public API gives description, language and stars", async () => {
    const { deps, requested } = fakeNet({
      "https://api.github.com/repos/vercel/next.js": {
        type: "application/json; charset=utf-8",
        body: JSON.stringify({ name: "next.js", full_name: "vercel/next.js", description: "The React Framework", language: "JavaScript", stargazers_count: 144023, owner: { login: "vercel", avatar_url: "https://avatars.githubusercontent.com/u/14985020?v=4" } }),
      },
    });
    expect(await fetchLinkPreview("https://github.com/vercel/next.js/issues", { deps })).toEqual({
      type: "github",
      title: "vercel/next.js",
      description: "The React Framework",
      image: "https://opengraph.githubassets.com/1/vercel/next.js",
      siteName: "GitHub",
      github: { owner: "vercel", repo: "next.js", language: "JavaScript", stars: 144023, avatar: "https://avatars.githubusercontent.com/u/14985020?v=4" },
    });
    expect(requested).toEqual(["https://api.github.com/repos/vercel/next.js"]);
  });

  it("GitHub: when the API is rate-limited, the page's meta tags are used, without stars", async () => {
    const { deps } = fakeNet({
      "https://api.github.com/repos/a/b": { status: 403, type: "application/json" },
      "https://github.com/a/b": { body: html(`<meta property="og:title" content="GitHub - a/b: Tools"><meta property="og:description" content="Tools for b">`) },
    });
    const p = await fetchLinkPreview("https://github.com/a/b", { deps });
    expect(p).toMatchObject({ type: "github", title: "GitHub - a/b: Tools", description: "Tools for b", github: { owner: "a", repo: "b" } });
    expect(p!.github!.stars).toBeUndefined();
  });

  it("YouTube: oEmbed title and channel, the video's thumbnail, and its duration when the page has it", async () => {
    const watch = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    const { deps } = fakeNet({
      [`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`]: { type: "application/json", body: JSON.stringify({ title: "Never Gonna Give You Up", author_name: "Rick Astley" }) },
      [watch]: { body: html(`<meta itemprop="duration" content="PT3M33S">`) },
    });
    expect(await fetchLinkPreview("https://youtu.be/dQw4w9WgXcQ", { deps })).toEqual({
      type: "youtube",
      title: "Never Gonna Give You Up",
      image: "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg",
      siteName: "YouTube",
      youtube: { channel: "Rick Astley", durationSeconds: 213 },
    });
  });

  it("YouTube: no thumbnail or title is shown for a video oEmbed doesn't know (private or removed)", async () => {
    const { deps } = fakeNet({});
    expect(await fetchLinkPreview("https://www.youtube.com/watch?v=xxxxxxxxxxx", { deps })).toBeNull();
  });

  it("papers: arXiv PDF links read the abstract page; a bare PDF is only marked as a PDF", async () => {
    const { deps, requested } = fakeNet({
      "https://arxiv.org/abs/1706.03762": { body: html(`<meta name="citation_title" content="Attention Is All You Need"><meta name="citation_author" content="Vaswani, Ashish">`) },
      "https://www.nature.com/x.pdf": { type: "application/pdf", body: "%PDF-1.7" },
    });
    expect(await fetchLinkPreview("https://arxiv.org/pdf/1706.03762", { deps })).toMatchObject({ type: "paper", title: "Attention Is All You Need", authors: ["Ashish Vaswani"] });
    expect(requested).toEqual(["https://arxiv.org/abs/1706.03762"]);
    expect(await fetchLinkPreview("https://www.nature.com/x.pdf", { deps })).toEqual({ type: "paper", isPdf: true, pdfUrl: "https://www.nature.com/x.pdf" });
  });

  it("LinkedIn is never requested, and failures return null", async () => {
    const { deps, requested } = fakeNet({});
    expect(await fetchLinkPreview("https://www.linkedin.com/posts/jane_x-activity-7123456789012345678-abcd", { deps })).toBeNull();
    expect(await fetchLinkPreview("https://unreachable.example/", { deps })).toBeNull();
    expect(requested).toEqual(["https://unreachable.example/"]);
  });
});
