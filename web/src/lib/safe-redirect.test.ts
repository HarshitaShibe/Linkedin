import { describe, expect, it } from "vitest";
import { safeNextPath } from "./safe-redirect";

describe("safeNextPath", () => {
  it("allows same-origin relative paths with query strings", () => {
    expect(safeNextPath("/posts?tag=1")).toBe("/posts?tag=1");
    expect(safeNextPath("/collections/abc#x")).toBe("/collections/abc#x");
  });
  it.each(["https://evil.com", "//evil.com", "/\\evil.com", "javascript:alert(1)", "evil", "", null, undefined, "/ok\r\nSet-Cookie: x"])(
    "rejects %s",
    (input) => {
      expect(safeNextPath(input as string)).toBe("/dashboard");
    },
  );
});
