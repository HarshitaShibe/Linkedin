import { describe, expect, it } from "vitest";
import { authorHandleFromUrl, parseLinkedInUrl, suggestTitleFromUrl } from "./linkedin-url";

function ok(input: string) {
  const r = parseLinkedInUrl(input);
  if (!r.ok) throw new Error(`expected ok for ${input}: ${r.error}`);
  return r.value;
}
function err(input: string) {
  const r = parseLinkedInUrl(input);
  if (r.ok) throw new Error(`expected error for ${input}`);
  return r.error;
}

describe("parseLinkedInUrl", () => {
  it("parses a /posts/ share URL and extracts the activity URN", () => {
    const v = ok("https://www.linkedin.com/posts/janedoe_product-strategy-activity-7234567890123456789-AbCd?utm_source=share&utm_medium=member_desktop");
    expect(v.kind).toBe("post");
    expect(v.urn).toBe("urn:li:activity:7234567890123456789");
    expect(v.canonicalKey).toBe("urn:li:activity:7234567890123456789");
    expect(v.url).toBe("https://www.linkedin.com/posts/janedoe_product-strategy-activity-7234567890123456789-AbCd/");
  });

  it("treats feed/update and /posts/ links to the same activity as duplicates", () => {
    const a = ok("https://www.linkedin.com/feed/update/urn:li:activity:7234567890123456789/");
    const b = ok("linkedin.com/posts/janedoe_hello-activity-7234567890123456789-xyz1");
    expect(a.canonicalKey).toBe(b.canonicalKey);
  });

  it("handles URL-encoded URNs, mobile and country hosts", () => {
    expect(ok("https://m.linkedin.com/feed/update/urn%3Ali%3Aactivity%3A7234567890123456789").urn).toBe("urn:li:activity:7234567890123456789");
    expect(ok("https://in.linkedin.com/posts/x_y-activity-7234567890123456789-a").urn).toBe("urn:li:activity:7234567890123456789");
  });

  it("normalises ugcPost and share URNs", () => {
    expect(ok("https://www.linkedin.com/feed/update/urn:li:ugcPost:7111111111111111111/").urn).toBe("urn:li:ugcPost:7111111111111111111");
    expect(ok("https://www.linkedin.com/feed/update/urn:li:share:7222222222222222222").urn).toBe("urn:li:share:7222222222222222222");
    expect(ok("https://www.linkedin.com/posts/a_b-ugcpost-7333333333333333333-x").urn).toBe("urn:li:ugcPost:7333333333333333333");
  });

  it("accepts articles, newsletters and events and keys them by normalised URL", () => {
    const a = ok("https://www.linkedin.com/pulse/how-we-scaled-jane-doe-abc1f/?trackingId=123");
    expect(a.kind).toBe("article");
    expect(a.canonicalKey).toBe("url:https://www.linkedin.com/pulse/how-we-scaled-jane-doe-abc1f/");
    expect(ok("https://linkedin.com/pulse/how-we-scaled-jane-doe-abc1f").canonicalKey).toBe(a.canonicalKey);
    expect(ok("https://www.linkedin.com/newsletters/the-weekly-7012345678901234567/").kind).toBe("newsletter");
    expect(ok("https://www.linkedin.com/events/7012345678901234567/").kind).toBe("event");
  });

  it("strips query strings and fragments and upgrades http to https", () => {
    const v = ok("http://linkedin.com/feed/update/urn:li:activity:7234567890123456789?foo=bar#comments");
    expect(v.url).toBe("https://www.linkedin.com/feed/update/urn:li:activity:7234567890123456789/");
  });

  it("rejects non-LinkedIn and look-alike hosts", () => {
    expect(err("https://example.com/posts/abc")).toMatch(/linkedin\.com/);
    expect(err("https://linkedin.com.evil.com/posts/a_b-activity-7234567890123456789-x")).toMatch(/linkedin\.com/);
    expect(err("https://evil-linkedin.com/posts/x")).toMatch(/linkedin\.com/);
    expect(err("https://user:pass@www.linkedin.com/posts/a_b-activity-7234567890123456789-x")).toBeTruthy();
  });

  it("rejects non-post LinkedIn pages, short links and junk", () => {
    expect(err("https://www.linkedin.com/in/janedoe/")).toMatch(/not a post/);
    expect(err("https://www.linkedin.com/feed/")).toMatch(/not a post/);
    expect(err("https://lnkd.in/abc123")).toMatch(/lnkd\.in/);
    expect(err("")).toMatch(/Paste/);
    expect(err("not a url at all")).toBeTruthy();
    expect(err("javascript:alert(1)")).toBeTruthy();
    expect(err("https://www.linkedin.com/" + "a".repeat(3000))).toMatch(/too long/);
  });
});

describe("suggestTitleFromUrl / authorHandleFromUrl", () => {
  it("derives a readable title from a post slug", () => {
    expect(suggestTitleFromUrl("https://www.linkedin.com/posts/janedoe_product-strategy-tips-activity-7234567890123456789-AbCd/")).toBe("Product strategy tips");
    expect(suggestTitleFromUrl("https://www.linkedin.com/pulse/how-we-scaled-to-1m-users-jane-doe-abc1f/")).toBe("How we scaled to 1m users jane doe");
    expect(suggestTitleFromUrl("https://www.linkedin.com/feed/update/urn:li:activity:7234567890123456789/")).toBe("");
  });

  it("extracts the author handle from /posts/ URLs only", () => {
    expect(authorHandleFromUrl("https://www.linkedin.com/posts/janedoe_x-activity-7234567890123456789-a/")).toBe("janedoe");
    expect(authorHandleFromUrl("https://www.linkedin.com/feed/update/urn:li:activity:7234567890123456789/")).toBeNull();
  });
});
