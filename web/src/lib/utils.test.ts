import { describe, expect, it } from "vitest";
import { pluralize, timeAgo } from "./utils";

describe("timeAgo", () => {
  const now = new Date("2026-06-15T12:00:00Z");
  it("formats relative times", () => {
    expect(timeAgo("2026-06-15T11:59:30Z", now)).toBe("just now");
    expect(timeAgo("2026-06-15T11:55:00Z", now)).toBe("5 minutes ago");
    expect(timeAgo("2026-06-14T12:00:00Z", now)).toBe("yesterday");
    expect(timeAgo("2026-04-15T12:00:00Z", now)).toBe("2 months ago");
  });
});

describe("pluralize", () => {
  it("handles singular and plural", () => {
    expect(pluralize(1, "post")).toBe("1 post");
    expect(pluralize(0, "post")).toBe("0 posts");
    expect(pluralize(1200, "post")).toBe("1,200 posts");
  });
});
