import { describe, expect, it } from "vitest";
import { buildCsp, generateNonce } from "./csp";

describe("buildCsp", () => {
  const base = { nonce: "abc123", supabaseUrl: "https://proj.supabase.co/", isDev: false, https: true };
  it("locks scripts to the nonce and forbids framing/objects in production", () => {
    const csp = buildCsp(base);
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toContain("connect-src 'self' https://proj.supabase.co;");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toMatch(/upgrade-insecure-requests$/);
  });
  it("relaxes only what dev tooling needs", () => {
    const csp = buildCsp({ ...base, isDev: true, https: false });
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).toContain("ws:");
    expect(csp).not.toContain("upgrade-insecure-requests");
  });
});

describe("generateNonce", () => {
  it("is random base64 of 16 bytes", () => {
    const a = generateNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(generateNonce()).not.toBe(a);
  });
});
