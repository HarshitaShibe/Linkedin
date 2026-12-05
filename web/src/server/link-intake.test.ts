// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { intakeLink } = await import("./link-intake");

const allow = async () => true;
const POST = "https://www.linkedin.com/feed/update/urn:li:activity:7123456789012345678/";

describe("intakeLink", () => {
  it("passes ordinary links through without any network call", async () => {
    const resolve = vi.fn();
    const r = await intakeLink("https://example.com/how-to-hire?utm_source=x", { allowResolve: allow, resolve });
    expect(resolve).not.toHaveBeenCalled();
    expect(r).toMatchObject({ ok: true, value: { url: "https://example.com/how-to-hire", originalUrl: null, resolution: { status: "none" }, suggestedTitle: "How to hire" } });
  });

  it("resolves short links and keeps the short link as the original", async () => {
    const resolve = vi.fn(async () => ({ ok: true as const, url: POST, hops: 1 }));
    const r = await intakeLink("https://lnkd.in/gAbC", { allowResolve: allow, resolve });
    expect(r).toMatchObject({
      ok: true,
      value: { url: POST, isLinkedIn: true, canonicalKey: "urn:li:activity:7123456789012345678", originalUrl: "https://lnkd.in/gAbC", resolution: { status: "resolved", from: "https://lnkd.in/gAbC", hops: 1 } },
    });
  });

  it("lets the short link be saved with a warning when resolution fails", async () => {
    const resolve = vi.fn(async () => ({ ok: false as const, reason: "timeout" as const, message: "Its site took too long to respond.", hops: 0 }));
    const r = await intakeLink("https://bit.ly/abc", { allowResolve: allow, resolve });
    expect(r).toMatchObject({ ok: true, value: { url: "https://bit.ly/abc", originalUrl: null, resolution: { status: "failed", message: "Its site took too long to respond." } } });
  });

  it("refuses short links that lead somewhere unsavable", async () => {
    const resolve = vi.fn(async () => ({ ok: true as const, url: "https://www.linkedin.com/in/someone/", hops: 1 }));
    const r = await intakeLink("https://bit.ly/abc", { allowResolve: allow, resolve });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toMatch(/leads to https:\/\/www\.linkedin\.com\/in\/someone\/.*not a post/);
  });

  it("does no network work when the rate limit says no", async () => {
    const resolve = vi.fn();
    const r = await intakeLink("https://bit.ly/abc", { allowResolve: async () => false, resolve });
    expect(resolve).not.toHaveBeenCalled();
    expect(r).toMatchObject({ ok: true, value: { url: "https://bit.ly/abc", resolution: { status: "failed" } } });
  });

  it("only accepts a client-supplied original URL that really is a short link", async () => {
    const opts = { allowResolve: allow, resolve: vi.fn() };
    expect(await intakeLink(POST, { ...opts, originalUrl: "https://lnkd.in/gAbC" })).toMatchObject({ ok: true, value: { originalUrl: "https://lnkd.in/gAbC" } });
    expect(await intakeLink(POST, { ...opts, originalUrl: "https://example.com/not-short" })).toMatchObject({ ok: true, value: { originalUrl: null } });
    expect(await intakeLink(POST, { ...opts, originalUrl: "javascript:alert(1)" })).toMatchObject({ ok: true, value: { originalUrl: null } });
    expect(opts.resolve).not.toHaveBeenCalled();
  });

  it("rejects invalid input", async () => {
    expect(await intakeLink("http://127.0.0.1/admin", { allowResolve: allow })).toMatchObject({ ok: false });
  });
});
