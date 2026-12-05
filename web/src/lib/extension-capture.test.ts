import { describe, expect, it } from "vitest";
// The browser extension's pure helper for "which URL did the user right-click?".
import { urlFromClick, urlFromSelection } from "../../../extension/src/capture.js";

describe("extension: urlFromClick", () => {
  const page = "https://news.example.com/today";
  it("prefers the right-clicked link", () => {
    expect(urlFromClick({ linkUrl: "https://bit.ly/x", selectionText: "https://other.com", pageUrl: page })).toBe("https://bit.ly/x");
  });
  it("uses selected text when it is a URL, else the page", () => {
    expect(urlFromClick({ selectionText: " https://example.com/a ", pageUrl: page })).toBe("https://example.com/a");
    expect(urlFromClick({ selectionText: "bit.ly/abc", pageUrl: page })).toBe("https://bit.ly/abc");
    expect(urlFromClick({ selectionText: "a sentence about things", pageUrl: page })).toBe(page);
    expect(urlFromClick({ selectionText: "javascript:alert(1)", pageUrl: page })).toBe(page);
  });
  it("falls back to the page URL", () => {
    expect(urlFromClick({ pageUrl: page })).toBe(page);
    expect(urlFromClick({})).toBeNull();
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
