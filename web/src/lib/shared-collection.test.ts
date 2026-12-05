import { describe, expect, it } from "vitest";
import { inviteEmailSchema, parseSharedCollection, shareUrl, SHARE_TOKEN_RE } from "./shared-collection";

const valid = {
  collection: { id: "c1", name: "Reads", description: null, color: "blue", icon: null },
  owner_name: "Alice",
  posts: [{ id: "p1", url: "https://example.com", title: "T", description: null, author_name: null, created_at: "2026-12-01T00:00:00Z", tags: ["ai"] }],
};

describe("shared collections", () => {
  it("parses the database payload and rejects anything else", () => {
    expect(parseSharedCollection(valid)).toEqual(valid);
    expect(parseSharedCollection(null)).toBeNull();
    expect(parseSharedCollection({ collection: {} })).toBeNull();
  });
  it("drops fields that are not part of the shared view", () => {
    const withNotes = { ...valid, posts: [{ ...valid.posts[0], notes: "secret" }] };
    expect(JSON.stringify(parseSharedCollection(withNotes))).not.toContain("secret");
  });
  it("builds share URLs and checks token format", () => {
    expect(shareUrl("https://app.example.com/", "a".repeat(32))).toBe(`https://app.example.com/s/${"a".repeat(32)}`);
    expect(SHARE_TOKEN_RE.test("Ab-_".repeat(8))).toBe(true);
    expect(SHARE_TOKEN_RE.test("short")).toBe(false);
    expect(SHARE_TOKEN_RE.test("a".repeat(31) + "/")).toBe(false);
  });
  it("normalises invite emails", () => {
    expect(inviteEmailSchema.parse("  Bob@Example.COM ")).toBe("bob@example.com");
    expect(inviteEmailSchema.safeParse("nope").success).toBe(false);
  });
});
