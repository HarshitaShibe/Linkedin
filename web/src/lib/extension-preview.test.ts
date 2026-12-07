import { describe, expect, it } from "vitest";
// The browser extension's preview card and tag-chip helpers.
import { addTags, buildPreview, cleanTabTitle, normalizeTag, samePage, usableTab } from "../../../extension/src/preview.js";

const linkedin = {
  url: "https://www.linkedin.com/posts/janedoe_cold-email-activity-7444444444444444444-AbCd",
  host: "www.linkedin.com",
  isLinkedIn: true,
  kind: "post",
  author: "janedoe",
  suggestedTitle: "Cold email",
};
const article = { url: "https://news.example.org/2026/ai-hiring", host: "news.example.org", isLinkedIn: false, kind: "link", author: null, suggestedTitle: "Ai hiring" };

describe("buildPreview", () => {
  it("LinkedIn: source, author handle and suggested title; never the tab's title or favicon", () => {
    const tab = { url: linkedin.url, title: "(3) Jane Doe on LinkedIn: the full post text…", favIconUrl: "https://static.licdn.com/favicon.ico" };
    const p = buildPreview(linkedin, tab);
    expect(p).toMatchObject({ source: "LinkedIn post · janedoe", title: "Cold email", suggestedTitle: "Cold email", icon: { type: "linkedin" } });
    expect(JSON.stringify(p)).not.toContain("full post text");
  });

  it("another site open in the tab: its page title (without the site suffix) and favicon", () => {
    const p = buildPreview(article, { url: `${article.url}#top`, title: "How AI changes hiring | Example News", favIconUrl: "https://news.example.org/favicon.ico" });
    expect(p).toMatchObject({ source: "news.example.org", title: "How AI changes hiring", icon: { type: "favicon", src: "https://news.example.org/favicon.ico" } });
  });

  it("a right-clicked link (not the tab's page): suggested title and a monogram", () => {
    const p = buildPreview(article, { url: "https://elsewhere.test/", title: "Elsewhere", favIconUrl: "https://elsewhere.test/f.ico" });
    expect(p).toMatchObject({ title: "Ai hiring", icon: { type: "monogram", letter: "N" } });
  });

  it("missing metadata: the host stands in as a muted title, and the title field stays empty", () => {
    const p = buildPreview({ ...article, suggestedTitle: "" }, null);
    expect(p).toMatchObject({ title: "news.example.org", titleIsFallback: true, suggestedTitle: "" });
  });

  it("ignores non-https favicons", () => {
    const p = buildPreview(article, { url: article.url, title: "T", favIconUrl: "http://news.example.org/f.ico" });
    expect(p.icon.type).toBe("monogram");
  });
});

describe("tab helpers", () => {
  it("compares pages without fragment or trailing slash", () => {
    expect(samePage("https://a.test/x/", "https://a.test/x#y")).toBe(true);
    expect(samePage("https://a.test/x", "https://a.test/y")).toBe(false);
    expect(samePage("nope", "https://a.test")).toBe(false);
  });
  it("uses the tab for the short link it came from", () => {
    expect(usableTab({ ...article, originalUrl: "https://bit.ly/x" }, { url: "https://bit.ly/x" })).not.toBeNull();
  });
  it("cleans tab titles", () => {
    expect(cleanTabTitle("  Title  |  Example  ", "www.example.com")).toBe("Title");
    expect(cleanTabTitle("Pros - cons - Medium", "medium.com")).toBe("Pros - cons");
    expect(cleanTabTitle("Keep - this", "example.com")).toBe("Keep - this");
    expect(cleanTabTitle("https://example.com/x", "example.com")).toBeNull();
    expect(cleanTabTitle("example.com", "example.com")).toBeNull();
    expect(cleanTabTitle("", "example.com")).toBeNull();
  });
});

describe("tags", () => {
  it("normalises one tag", () => {
    expect(normalizeTag(" #AI ")).toBe("AI");
    expect(normalizeTag("##")).toBeNull();
    expect(normalizeTag("x".repeat(50))).toHaveLength(40);
  });
  it("adds comma-separated tags without duplicates, up to 20", () => {
    expect(addTags(["ai"], "AI, hiring, #hiring, , growth")).toEqual(["ai", "hiring", "growth"]);
    const many = addTags([], Array.from({ length: 30 }, (_, i) => `t${i}`).join(","));
    expect(many).toHaveLength(20);
  });
});
