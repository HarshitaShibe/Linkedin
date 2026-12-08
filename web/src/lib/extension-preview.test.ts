import { describe, expect, it } from "vitest";
// The browser extension's preview card and tag-chip helpers.
import {
  addTags,
  buildPreview,
  cleanTabTitle,
  describePosition,
  linkedInPageKind,
  mainPostIndex,
  mayShowPosts,
  normalizeTag,
  samePage,
  savedLabel,
  usableTab,
} from "../../../extension/src/preview.js";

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
    expect(p).toMatchObject({ source: "LinkedIn post · janedoe", title: "Cold email", suggestedTitle: "Cold email", icon: "linkedin" });
    expect(JSON.stringify(p)).not.toContain("full post text");
  });

  it("another site open in the tab: its page title (without the site suffix) and the clean website icon", () => {
    const p = buildPreview(article, { url: `${article.url}#top`, title: "How AI changes hiring | Example News", favIconUrl: "https://news.example.org/favicon.ico" });
    expect(p).toMatchObject({ source: "news.example.org", title: "How AI changes hiring", titleFromTab: true, icon: "article" });
    expect(JSON.stringify(p)).not.toContain("favicon");
  });

  it("a right-clicked link (not the tab's page): suggested title, nothing from the tab", () => {
    const p = buildPreview(article, { url: "https://elsewhere.test/", title: "Elsewhere", favIconUrl: "https://elsewhere.test/f.ico" });
    expect(p).toMatchObject({ title: "Ai hiring", titleFromTab: false, icon: "article" });
  });

  it("missing metadata: the host stands in as a muted title, and the title field stays empty", () => {
    const p = buildPreview({ ...article, suggestedTitle: "" }, null);
    expect(p).toMatchObject({ title: "news.example.org", titleIsFallback: true, suggestedTitle: "" });
  });

  it("each source gets its own clean icon; unknown sources fall back to the website icon", () => {
    for (const source of ["paper", "github", "youtube", "article"]) expect(buildPreview({ ...article, source }, null).icon).toBe(source);
    expect(buildPreview({ ...article, source: "weird" }, null).icon).toBe("article");
    expect(buildPreview(article, null).icon).toBe("article");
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

describe("LinkedIn pages that aren't one post", () => {
  it("names the kind of page from its path", () => {
    expect(linkedInPageKind("https://www.linkedin.com/feed/")).toBe("feed");
    expect(linkedInPageKind("https://www.linkedin.com/")).toBe("feed");
    expect(linkedInPageKind("https://www.linkedin.com/in/jane/recent-activity/all/")).toBe("profile");
    expect(linkedInPageKind("https://www.linkedin.com/company/acme/posts/")).toBe("company");
    expect(linkedInPageKind("https://www.linkedin.com/feed/hashtag/ai/")).toBe("hashtag");
    expect(linkedInPageKind("https://www.linkedin.com/messaging/thread/1/")).toBe("messaging");
    expect(linkedInPageKind("https://www.linkedin.com/notifications/")).toBe("page");
    expect(mayShowPosts("messaging")).toBe(false);
    expect(mayShowPosts("profile")).toBe(true);
  });

  it("describes where a post sits on screen", () => {
    const vh = 700;
    expect(describePosition({ top: 0, bottom: 280, visible: 280, viewport: vh })).toBe("Top of your screen");
    expect(describePosition({ top: 300, bottom: 580, visible: 280, viewport: vh })).toBe("Middle of your screen");
    expect(describePosition({ top: 600, bottom: 880, visible: 100, viewport: vh })).toBe("Lower on your screen, partly visible");
    expect(describePosition({ top: -500, bottom: 120, visible: 120, viewport: vh })).toBe("Top of your screen, partly visible");
  });

  it("picks the post across the middle of the screen, else the most visible", () => {
    const vh = 700;
    expect(mainPostIndex([])).toBe(-1);
    expect(mainPostIndex([{ top: 0, bottom: 280, visible: 280, viewport: vh }, { top: 300, bottom: 580, visible: 280, viewport: vh }])).toBe(1);
    expect(mainPostIndex([{ top: 0, bottom: 200, visible: 200, viewport: vh }, { top: 400, bottom: 700, visible: 300, viewport: vh }])).toBe(1);
  });

  it("labels the saved screen by the link's source", () => {
    expect(savedLabel({ isLinkedIn: true }, null)).toBe("LinkedIn");
    expect(savedLabel({ isLinkedIn: false, source: "github" }, null)).toBe("GitHub");
    expect(savedLabel({ isLinkedIn: false, source: "article" }, null)).toBe("Website");
    expect(savedLabel({ isLinkedIn: false, source: "article" }, "Article")).toBe("Article");
    expect(savedLabel(null, null)).toBe("Website");
  });
});
