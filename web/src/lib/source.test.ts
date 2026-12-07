import { describe, expect, it } from "vitest";
import { PAPER_HOSTS, isSource, sourceOfHost, sourceOfUrl } from "./source";

describe("sourceOfUrl", () => {
  it("recognises LinkedIn, YouTube and GitHub on any subdomain", () => {
    expect(sourceOfUrl("https://www.linkedin.com/posts/jane_x-activity-1")).toBe("linkedin");
    expect(sourceOfUrl("https://in.linkedin.com/pulse/x")).toBe("linkedin");
    expect(sourceOfUrl("https://youtu.be/abc")).toBe("youtube");
    expect(sourceOfUrl("https://m.youtube.com/watch?v=abc")).toBe("youtube");
    expect(sourceOfUrl("https://github.com/org/repo")).toBe("github");
    expect(sourceOfUrl("https://gist.github.com/u/1")).toBe("github");
  });

  it("recognises research hosts as papers", () => {
    expect(sourceOfUrl("https://arxiv.org/abs/2401.00001")).toBe("paper");
    expect(sourceOfUrl("https://export.arxiv.org/pdf/2401.00001")).toBe("paper");
    expect(sourceOfUrl("https://doi.org/10.1145/1")).toBe("paper");
    expect(sourceOfUrl("https://ieeexplore.ieee.org/document/1")).toBe("paper");
    expect(sourceOfUrl("https://www.nature.com/articles/x")).toBe("paper");
    for (const host of PAPER_HOSTS) expect(sourceOfHost(host)).toBe("paper");
  });

  it("treats everything else, and look-alike hosts, as articles and links", () => {
    expect(sourceOfUrl("https://example.com/blog")).toBe("article");
    expect(sourceOfUrl("https://notlinkedin.com/x")).toBe("article");
    expect(sourceOfUrl("https://linkedin.com.evil.test/x")).toBe("article");
    expect(sourceOfUrl("https://mygithub.com/x")).toBe("article");
    expect(sourceOfUrl("not a url")).toBe("article");
  });

  it("validates source names", () => {
    expect(isSource("paper")).toBe(true);
    expect(isSource("podcast")).toBe(false);
    expect(isSource(null)).toBe(false);
  });
});
