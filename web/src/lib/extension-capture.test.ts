import { describe, expect, it } from "vitest";
// The browser extension's pure helpers for "which URL did the user right-click?".
import { isLinkedInNonPost, pickUrl, shouldDetectLinkedInPost, urlFromSelection } from "../../../extension/src/capture.js";

const page = "https://news.example.com/today";

describe("extension: pickUrl priority", () => {
  it("1. a link wins over everything", () => {
    expect(pickUrl({ linkUrl: "https://bit.ly/x", srcUrl: "https://img.example.com/a.png", mediaType: "image", selectionText: "https://other.com", pageUrl: page })).toEqual({ url: "https://bit.ly/x", source: "link" });
  });
  it("2. an image gives its URL", () => {
    expect(pickUrl({ srcUrl: "https://img.example.com/a.png", mediaType: "image", pageUrl: page })).toEqual({ url: "https://img.example.com/a.png", source: "image" });
  });
  it("3. a video gives its file, else its embedded player page, else falls through with a note", () => {
    expect(pickUrl({ srcUrl: "https://cdn.example.com/v.mp4", mediaType: "video", pageUrl: page })).toEqual({ url: "https://cdn.example.com/v.mp4", source: "video" });
    expect(pickUrl({ srcUrl: "blob:https://www.youtube.com/123", mediaType: "video", frameUrl: "https://www.youtube.com/embed/abcdefghijk", pageUrl: page })).toEqual({
      url: "https://www.youtube.com/embed/abcdefghijk",
      source: "player",
    });
    expect(pickUrl({ srcUrl: "blob:https://www.linkedin.com/x", mediaType: "video", pageUrl: page })).toEqual({ url: page, source: "page", note: "That video isn't available as a web link." });
    expect(pickUrl({ srcUrl: "data:image/png;base64,AAAA", mediaType: "image", pageUrl: page })).toMatchObject({ url: page, source: "page", note: expect.stringMatching(/image/) });
  });
  it("4. selected text that is a URL", () => {
    expect(pickUrl({ selectionText: " https://example.com/a ", pageUrl: page })).toEqual({ url: "https://example.com/a", source: "selection" });
    expect(pickUrl({ selectionText: "bit.ly/abc", pageUrl: page })).toEqual({ url: "https://bit.ly/abc", source: "selection" });
    expect(pickUrl({ selectionText: "a sentence about things", pageUrl: page })).toEqual({ url: page, source: "page" });
    expect(pickUrl({ selectionText: "javascript:alert(1)", pageUrl: page })).toEqual({ url: page, source: "page" });
  });
  it("6. otherwise the page; missing or non-web URLs are handled", () => {
    expect(pickUrl({ pageUrl: page })).toEqual({ url: page, source: "page" });
    expect(pickUrl({ linkUrl: "mailto:a@b.c", pageUrl: page })).toEqual({ url: page, source: "page" });
    expect(pickUrl({})).toMatchObject({ url: null, source: "none" });
    expect(pickUrl({ pageUrl: "chrome://newtab/" })).toMatchObject({ url: null, source: "none" });
  });
});

describe("extension: when to ask LinkedIn which post was clicked", () => {
  const feed = "https://www.linkedin.com/feed/";
  it("only on LinkedIn, and only when nothing better was picked", () => {
    expect(shouldDetectLinkedInPost({ pageUrl: feed }, { url: feed, source: "page" })).toBe(true);
    expect(shouldDetectLinkedInPost({ pageUrl: feed }, { url: "https://www.linkedin.com/in/alice/", source: "link" })).toBe(true);
    expect(shouldDetectLinkedInPost({ pageUrl: feed }, { url: "https://lnkd.in/abc", source: "link" })).toBe(false);
    expect(shouldDetectLinkedInPost({ pageUrl: feed }, { url: "https://www.linkedin.com/feed/update/urn:li:activity:1234567/", source: "link" })).toBe(false);
    expect(shouldDetectLinkedInPost({ pageUrl: feed }, { url: "https://media.licdn.com/x.jpg", source: "image" })).toBe(false);
    expect(shouldDetectLinkedInPost({ pageUrl: page }, { url: page, source: "page" })).toBe(false);
  });
  it("recognises non-post LinkedIn links", () => {
    expect(isLinkedInNonPost("https://www.linkedin.com/in/alice/")).toBe(true);
    expect(isLinkedInNonPost("https://www.linkedin.com/feed/hashtag/ai/")).toBe(true);
    expect(isLinkedInNonPost("https://www.linkedin.com/posts/jane_x-activity-7123456789012345678-AbCd")).toBe(false);
    expect(isLinkedInNonPost("https://www.linkedin.com/feed/update/urn:li:activity:7123456789012345678/")).toBe(false);
    expect(isLinkedInNonPost("https://linkedin.com.evil.com/in/x")).toBe(false);
  });
});

describe("extension: urlFromSelection", () => {
  it("accepts URLs and bare domains with paths only", () => {
    expect(urlFromSelection("www.linkedin.com/posts/x")).toBe("https://www.linkedin.com/posts/x");
    expect(urlFromSelection("http://example.com")).toBe("http://example.com/");
    expect(urlFromSelection("hello")).toBeNull();
    expect(urlFromSelection("two words.com")).toBeNull();
    expect(urlFromSelection("ftp://example.com")).toBeNull();
    expect(urlFromSelection("")).toBeNull();
  });
});
