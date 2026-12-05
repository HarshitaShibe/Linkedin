import { describe, expect, it } from "vitest";
import { isLocalHostname, isShortenerHost, linkInfo, parseSaveUrl, suggestTitle } from "./save-url";

const ok = (input: string) => {
  const r = parseSaveUrl(input);
  if (!r.ok) throw new Error(`expected ok for ${input}: ${r.error}`);
  return r.value;
};
const err = (input: string) => {
  const r = parseSaveUrl(input);
  if (r.ok) throw new Error(`expected error for ${input}`);
  return r.error;
};

describe("parseSaveUrl — links from any website", () => {
  it("accepts ordinary web links and labels them", () => {
    const v = ok("https://www.example.com/blog/hello-world");
    expect(v).toMatchObject({ kind: "link", host: "example.com", isLinkedIn: false, isShortLink: false });
    expect(v.url).toBe("https://www.example.com/blog/hello-world");
    expect(ok("example.com/a").url).toBe("https://example.com/a");
    expect(ok("http://example.com/a").url).toBe("http://example.com/a");
  });

  it("removes only known tracking parameters", () => {
    const v = ok("https://example.com/p?id=5&utm_source=nl&UTM_Medium=x&fbclid=abc&gclid=1&page=2#section");
    expect(v.url).toBe("https://example.com/p?id=5&page=2#section");
    expect(v.removedParams.sort()).toEqual(["UTM_Medium", "fbclid", "gclid", "utm_source"].sort());
    // Site-specific share trackers only on that site.
    expect(ok("https://youtu.be/abc?si=xyz&t=42").url).toBe("https://youtu.be/abc?t=42");
    expect(ok("https://x.com/u/status/1?s=20&t=abc").url).toBe("https://x.com/u/status/1");
    expect(ok("https://example.com/?s=search&t=1&si=2").url).toBe("https://example.com/?s=search&t=1&si=2");
  });

  it("gives equivalent URLs the same duplicate key", () => {
    const key = ok("https://www.example.com/a/?b=2&a=1").canonicalKey;
    expect(ok("http://example.com/a?a=1&b=2&utm_campaign=z").canonicalKey).toBe(key);
    expect(ok("https://example.com/a?a=1&b=2#intro").canonicalKey).toBe(key);
    expect(ok("https://example.com/a?a=1&b=3").canonicalKey).not.toBe(key);
    // App routes in the fragment do identify the page.
    expect(ok("https://app.example.com/#/inbox").canonicalKey).not.toBe(ok("https://app.example.com/#/settings").canonicalKey);
  });

  it("refuses non-web schemes, credentials, local and private addresses", () => {
    expect(err("javascript:alert(1)")).toMatch(/Only web links/);
    expect(err("ftp://example.com/x")).toMatch(/Only web links/);
    expect(err("data:text/html,hi")).toMatch(/Only web links/);
    expect(err("https://user:pw@example.com/")).toMatch(/valid link/);
    for (const local of ["http://localhost:3000/", "http://127.0.0.1/", "http://10.0.0.1/", "http://192.168.1.1/", "http://169.254.169.254/latest/meta-data", "http://[::1]/", "http://printer.local/", "http://intranet/", "http://0x7f.1/", "http://2130706433/"]) {
      expect(err(local), local).toMatch(/local or private/);
    }
    expect(err("not a url")).toMatch(/valid link/);
    expect(err("")).toMatch(/Paste a link/);
  });

  it("keeps LinkedIn's rules for LinkedIn URLs", () => {
    const v = ok("https://www.linkedin.com/feed/update/urn:li:activity:7123456789012345678/?utm_source=share");
    expect(v).toMatchObject({ isLinkedIn: true, kind: "post", canonicalKey: "urn:li:activity:7123456789012345678" });
    expect(err("https://www.linkedin.com/in/someone/")).toMatch(/LinkedIn URL, but not a post/);
    // Look-alike hosts are just ordinary links, never treated as LinkedIn.
    expect(ok("https://linkedin.com.evil.com/posts/x").isLinkedIn).toBe(false);
  });

  it("unwraps redirect wrappers without any network access", () => {
    const target = "https://www.linkedin.com/posts/jane_hello-activity-7123456789012345678-AbCd";
    const v = ok(`https://www.linkedin.com/redir/redirect?url=${encodeURIComponent(target)}&urlhash=x`);
    expect(v).toMatchObject({ isLinkedIn: true, canonicalKey: "urn:li:activity:7123456789012345678" });
    expect(v.unwrappedFrom).toContain("/redir/redirect");
    expect(ok(`https://www.google.com/url?q=${encodeURIComponent("https://example.com/x?utm_source=g")}&sa=D`).url).toBe("https://example.com/x");
    expect(ok(`https://l.facebook.com/l.php?u=${encodeURIComponent("https://example.com/y")}`).url).toBe("https://example.com/y");
    expect(err(`https://www.google.com/url?q=${encodeURIComponent("javascript:alert(1)")}`)).toMatch(/Only web links/);
    expect(err(`https://www.google.com/url?q=${encodeURIComponent("http://127.0.0.1/")}`)).toMatch(/local or private/);
  });

  it("turns embedded YouTube players into the watch page", () => {
    expect(ok("https://www.youtube.com/embed/dQw4w9WgXcQ?start=42&rel=0").url).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42");
    expect(ok("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ").canonicalKey).toBe(ok("https://youtube.com/watch?v=dQw4w9WgXcQ&si=x").canonicalKey);
  });

  it("flags short links for server-side resolution", () => {
    for (const s of ["https://bit.ly/abc", "https://www.bit.ly/abc", "lnkd.in/gXyZ", "https://t.co/xyz", "https://tinyurl.com/abc", "https://youtu.be/dQw4w9WgXcQ"]) {
      expect(ok(s).isShortLink, s).toBe(true);
    }
    expect(ok("https://example.com/").isShortLink).toBe(false);
    expect(isShortenerHost("BIT.LY")).toBe(true);
    expect(isShortenerHost("notbit.ly")).toBe(false);
  });
});

describe("isLocalHostname", () => {
  it("separates public names from local ones", () => {
    expect(isLocalHostname("example.com")).toBe(false);
    expect(isLocalHostname("8.8.8.8")).toBe(false);
    expect(isLocalHostname("172.15.0.1")).toBe(false);
    expect(isLocalHostname("172.16.0.1")).toBe(true);
    expect(isLocalHostname("100.64.0.1")).toBe(true);
    expect(isLocalHostname("[fd00::1]")).toBe(true);
    expect(isLocalHostname("metadata.google.internal")).toBe(true);
  });
});

describe("suggestTitle", () => {
  const t = (url: string) => suggestTitle(ok(url));
  it("uses a readable slug, skipping ids, else the host", () => {
    expect(t("https://example.com/blog/how-we-scaled-postgres.html")).toBe("How we scaled postgres");
    expect(t("https://example.com/articles/my-great-post/12345")).toBe("My great post");
    expect(t("https://example.com/p/550e8400-e29b-41d4-a716-446655440000")).toBe("example.com");
    expect(t("https://www.example.com/")).toBe("example.com");
    expect(t("https://bit.ly/abc")).toBe("");
    expect(t("https://www.linkedin.com/posts/jane_cold-email-templates-activity-7123456789012345678-AbCd")).toBe("Cold email templates");
  });
});

describe("linkInfo", () => {
  it("labels hosts for the UI", () => {
    expect(linkInfo("https://www.github.com/x")).toEqual({ host: "github.com", isLinkedIn: false });
    expect(linkInfo("https://www.linkedin.com/posts/x")).toEqual({ host: "linkedin.com", isLinkedIn: true });
    expect(linkInfo("nope")).toEqual({ host: "", isLinkedIn: false });
  });
});
