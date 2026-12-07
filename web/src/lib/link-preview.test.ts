import { describe, expect, it } from "vitest";
import {
  cleanText,
  decodeEntities,
  formatDuration,
  githubRepo,
  hasPreviewContent,
  isoDurationSeconds,
  paperPageUrl,
  parseHtmlPreview,
  parseStoredPreview,
  personName,
  previewAspect,
  previewMeta,
  youtubeVideoId,
} from "./link-preview";

const head = (inner: string) => `<!doctype html><html><head>${inner}</head><body><p>Body text is never used.</p></body></html>`;

describe("parseHtmlPreview", () => {
  it("reads Open Graph first, with entities decoded and relative URLs made absolute", () => {
    const p = parseHtmlPreview(
      head(`<title>Tab title</title>
        <meta property="og:title" content="Ship it &amp; learn">
        <meta property="og:description" content="What we&#39;ve learned   shipping weekly.">
        <meta property="og:image" content="/img/cover.png">
        <meta property="og:site_name" content="Example Blog">
        <link rel="icon" href="/favicon.ico">`),
      "https://blog.example.com/posts/ship",
      "page",
    );
    expect(p).toEqual({
      type: "website",
      title: "Ship it & learn",
      description: "What we've learned shipping weekly.",
      image: "https://blog.example.com/img/cover.png",
      siteName: "Example Blog",
      favicon: "https://blog.example.com/favicon.ico",
    });
  });

  it("falls back to Twitter Card, standard meta and <title>", () => {
    const p = parseHtmlPreview(
      head(`<title>Only a title | Site</title><meta name="description" content="Plain description"><meta name="twitter:image" content="https://cdn.example.com/t.jpg">`),
      "https://example.com/",
      "page",
    );
    expect(p).toMatchObject({ type: "website", title: "Only a title | Site", description: "Plain description", image: "https://cdn.example.com/t.jpg" });
  });

  it("an article: og:type or JSON-LD, with the author (never a profile URL as a name)", () => {
    const ld = JSON.stringify({ "@context": "https://schema.org", "@graph": [{ "@type": "WebPage" }, { "@type": "BlogPosting", headline: "LD headline", author: [{ name: "Grace Hopper" }], datePublished: "2026-11-02" }] });
    const p = parseHtmlPreview(
      head(`<meta property="og:title" content="OG title"><meta property="article:author" content="https://example.com/authors/grace"><script type="application/ld+json">${ld}</script>`),
      "https://example.com/a",
      "page",
    );
    expect(p).toMatchObject({ type: "article", title: "OG title", author: "Grace Hopper", published: "2026-11-02" });
  });

  it("a paper: citation_* tags give title, authors (First Last), venue, PDF and date", () => {
    const p = parseHtmlPreview(
      head(`<meta name="citation_title" content="Attention Is All You Need">
        <meta name="citation_author" content="Vaswani, Ashish"><meta name="citation_author" content="Shazeer, Noam">
        <meta name="citation_journal_title" content="NeurIPS"><meta name="citation_pdf_url" content="https://example.org/paper.pdf">
        <meta name="citation_publication_date" content="2017/06/12"><meta property="og:description" content="The dominant sequence models…">`),
      "https://example.org/abs/1",
      "paper",
    );
    expect(p).toMatchObject({
      type: "paper",
      title: "Attention Is All You Need",
      authors: ["Ashish Vaswani", "Noam Shazeer"],
      venue: "NeurIPS",
      pdfUrl: "https://example.org/paper.pdf",
      published: "2017/06/12",
    });
  });

  it("drops insecure and non-web images and caps long text", () => {
    const p = parseHtmlPreview(
      head(`<meta property="og:image" content="javascript:alert(1)"><meta property="og:description" content="${"word ".repeat(300)}">`),
      "http://plain.example.com/",
      "page",
    );
    expect(p.image).toBeUndefined();
    expect(p.description!.length).toBeLessThanOrEqual(600);
    expect(p.description!.endsWith("…")).toBe(true);
  });

  it("returns only the type when the page says nothing", () => {
    expect(parseHtmlPreview("<html><body>Hi</body></html>", "https://x.example/", "page")).toEqual({ type: "website" });
  });

  it("ignores broken JSON-LD", () => {
    expect(parseHtmlPreview(head(`<script type="application/ld+json">{nope</script>`), "https://x.example/", "page")).toEqual({ type: "website" });
  });
});

describe("parseStoredPreview", () => {
  it("keeps valid fields and drops anything invalid (it's user-writable data)", () => {
    expect(
      parseStoredPreview({
        type: "github",
        title: "a/b",
        image: "http://insecure.example/x.png",
        favicon: "javascript:alert(1)",
        github: { owner: "a", repo: "b", stars: -3 },
        extra: "ignored",
      }),
    ).toEqual({ type: "github", title: "a/b" });
    expect(parseStoredPreview({ type: "evil" })).toBeNull();
    expect(parseStoredPreview(null)).toBeNull();
    expect(parseStoredPreview([])).toBeNull();
  });
  it("hasPreviewContent needs more than a type", () => {
    expect(hasPreviewContent({ type: "website" })).toBe(false);
    expect(hasPreviewContent({ type: "website", title: "T" })).toBe(true);
  });
});

describe("previewMeta", () => {
  it("gives each type its own facts, and never invents missing ones", () => {
    expect(previewMeta({ type: "github", github: { owner: "vercel", repo: "next.js", language: "TypeScript", stars: 130_400 } }, "github.com")).toEqual([
      "vercel/next.js",
      "TypeScript",
      "★ 130.4K",
    ]);
    expect(previewMeta({ type: "youtube", youtube: { channel: "Fireship", durationSeconds: 3723 } }, "www.youtube.com")).toEqual(["Fireship", "1:02:03"]);
    expect(previewMeta({ type: "paper", authors: ["A", "B", "C", "D"], venue: "ICML", pdfUrl: "https://x/p.pdf" }, "arxiv.org")).toEqual(["A, B, C et al.", "ICML", "PDF"]);
    expect(previewMeta({ type: "article", author: "Grace" }, "www.example.com")).toEqual(["example.com", "Grace"]);
    expect(previewMeta({ type: "website", siteName: "MDN" }, "developer.mozilla.org")).toEqual(["MDN"]);
    expect(previewMeta({ type: "youtube" }, "youtube.com")).toEqual(["youtube.com"]);
  });
  it("keeps the source's image shape", () => {
    expect(previewAspect({ type: "youtube" })).toBe("16 / 9");
    expect(previewAspect({ type: "article" })).toBe("1.91 / 1");
  });
});

describe("recognising links", () => {
  it("YouTube video IDs from every URL form", () => {
    for (const u of [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10",
      "https://youtu.be/dQw4w9WgXcQ",
      "https://m.youtube.com/shorts/dQw4w9WgXcQ",
      "https://www.youtube.com/embed/dQw4w9WgXcQ",
      "https://www.youtube.com/live/dQw4w9WgXcQ",
    ]) {
      expect(youtubeVideoId(u), u).toBe("dQw4w9WgXcQ");
    }
    expect(youtubeVideoId("https://www.youtube.com/@channel")).toBeNull();
    expect(youtubeVideoId("https://notyoutube.com/watch?v=dQw4w9WgXcQ")).toBeNull();
  });
  it("GitHub repositories, not GitHub's own pages", () => {
    expect(githubRepo("https://github.com/vercel/next.js/tree/canary/docs")).toEqual({ owner: "vercel", repo: "next.js" });
    expect(githubRepo("https://github.com/foo/bar.git")).toEqual({ owner: "foo", repo: "bar" });
    expect(githubRepo("https://github.com/topics/ai")).toBeNull();
    expect(githubRepo("https://github.com/vercel")).toBeNull();
    expect(githubRepo("https://gist.github.com/a/b")).toBeNull();
  });
  it("arXiv PDFs map to their abstract page", () => {
    expect(paperPageUrl("https://arxiv.org/pdf/1706.03762v7")).toBe("https://arxiv.org/abs/1706.03762v7");
    expect(paperPageUrl("https://arxiv.org/pdf/1706.03762.pdf")).toBe("https://arxiv.org/abs/1706.03762");
    expect(paperPageUrl("https://example.org/pdf/x")).toBe("https://example.org/pdf/x");
  });
});

describe("text helpers", () => {
  it("decodes entities, strips tags, collapses whitespace", () => {
    expect(decodeEntities("&lt;b&gt; &#x1F600; &amp;amp;")).toBe("<b> 😀 &amp;");
    expect(cleanText("  <b>Hello</b>\n\n world  ", 100)).toBe("Hello world");
    expect(cleanText("   ", 10)).toBeUndefined();
  });
  it("names and durations", () => {
    expect(personName("Hopper, Grace")).toBe("Grace Hopper");
    expect(personName("Grace Hopper")).toBe("Grace Hopper");
    expect(isoDurationSeconds("PT3M34S")).toBe(214);
    expect(isoDurationSeconds("PT1H")).toBe(3600);
    expect(isoDurationSeconds("nope")).toBeUndefined();
    expect(formatDuration(214)).toBe("3:34");
  });
});
