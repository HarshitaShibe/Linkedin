import { describe, expect, it } from "vitest";
import { collectionInputSchema, escapeLike, parsePostFilters, postInputSchema, tagInputSchema } from "./validation";

const UUID = "3f1c2a4e-8b7d-4c3a-9e2f-1a2b3c4d5e6f";

describe("postInputSchema", () => {
  it("trims, nulls empty optionals and defaults tags/favorite", () => {
    const v = postInputSchema.parse({ url: " https://www.linkedin.com/x ", title: "  Hello ", description: "  ", notes: "" });
    expect(v).toMatchObject({ url: "https://www.linkedin.com/x", title: "Hello", description: null, notes: null, authorName: null, collectionId: null, tagIds: [], isFavorite: false });
  });
  it("rejects empty titles, oversized notes, bad ids and too many tags", () => {
    expect(postInputSchema.safeParse({ url: "u", title: "   " }).success).toBe(false);
    expect(postInputSchema.safeParse({ url: "u", title: "t", notes: "x".repeat(10001) }).success).toBe(false);
    expect(postInputSchema.safeParse({ url: "u", title: "t", collectionId: "nope" }).success).toBe(false);
    expect(postInputSchema.safeParse({ url: "u", title: "t", tagIds: Array(21).fill(UUID) }).success).toBe(false);
  });
});

describe("collection and tag schemas", () => {
  it("validates collection name length and color enum", () => {
    expect(collectionInputSchema.parse({ name: " Growth " })).toMatchObject({ name: "Growth", color: "slate", description: null, icon: null });
    expect(collectionInputSchema.safeParse({ name: "x".repeat(61) }).success).toBe(false);
    expect(collectionInputSchema.safeParse({ name: "ok", color: "chartreuse" }).success).toBe(false);
  });
  it("strips leading # from tag names and rejects '#' alone", () => {
    expect(tagInputSchema.parse({ name: "##leadership" }).name).toBe("leadership");
    expect(tagInputSchema.safeParse({ name: "#" }).success).toBe(false);
  });
});

describe("parsePostFilters", () => {
  it("keeps valid values and silently drops invalid ones", () => {
    const f = parsePostFilters({ q: " ai ", collection: "bad", tag: `${UUID},nope`, favorites: "1", sort: "sideways", page: "-3" });
    expect(f.q).toBe("ai");
    expect(f.collection).toBeUndefined();
    expect(f.tag).toBeUndefined();
    expect(f.favorites).toBe("1");
    expect(f.sort).toBeUndefined();
    expect(f.page).toBeUndefined();
  });
  it("accepts 'none' collection, comma-separated tags and arrays", () => {
    expect(parsePostFilters({ collection: "none", tag: [UUID, UUID], sort: "custom", page: "2" })).toMatchObject({ collection: "none", tag: [UUID, UUID], sort: "custom", page: 2 });
  });
});

describe("escapeLike", () => {
  it("escapes LIKE wildcards and backslashes", () => {
    expect(escapeLike("50%_off\\")).toBe("50\\%\\_off\\\\");
  });
});
