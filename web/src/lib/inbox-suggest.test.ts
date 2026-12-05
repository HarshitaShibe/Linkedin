import { describe, expect, it } from "vitest";
import { suggestForPost, words, type FiledPost, type InboxPost } from "./inbox-suggest";

const collections = [
  { id: "growth", name: "Growth ideas", description: "Acquisition, retention and pricing experiments" },
  { id: "hiring", name: "Hiring", description: null },
  { id: "ml", name: "Machine learning", description: null },
];
const tags = [
  { id: "t-pricing", name: "pricing" },
  { id: "t-ai", name: "AI" },
  { id: "t-career", name: "career advice" },
];
const post = (p: Partial<InboxPost>): InboxPost => ({ id: "p", url: "https://www.linkedin.com/posts/x", title: "Untitled", description: null, author_name: null, ...p });
const filed = (f: Partial<FiledPost>): FiledPost => ({ url: "https://www.linkedin.com/posts/y", author_name: null, collection_id: null, tag_ids: [], ...f });

describe("words", () => {
  it("keeps content words, folds plurals, drops stopwords and numbers", () => {
    expect([...words("The 10 best Pricing experiments for SaaS!")].sort()).toEqual(["best", "experiment", "pricing", "saas"]);
    expect(words("class business").has("class")).toBe(true);
  });
});

describe("suggestForPost", () => {
  it("suggests the collection where the same author's posts were filed, with the reason", () => {
    const history = [filed({ author_name: "Lenny Rachitsky", collection_id: "growth" }), filed({ author_name: "lenny  rachitsky", collection_id: "growth" }), filed({ author_name: "Someone", collection_id: "hiring" })];
    const s = suggestForPost(post({ author_name: "Lenny Rachitsky" }), history, collections, tags);
    expect(s.collections[0]).toMatchObject({ id: "growth", reason: "2 posts by Lenny Rachitsky are here" });
    expect(s.collections.map((c) => c.id)).not.toContain("hiring");
  });

  it("uses the website, except LinkedIn which says nothing about the topic", () => {
    const history = [filed({ url: "https://arxiv.org/abs/1", collection_id: "ml", tag_ids: ["t-ai"] }), filed({ url: "https://www.linkedin.com/posts/z", collection_id: "hiring" })];
    const fromArxiv = suggestForPost(post({ url: "https://arxiv.org/abs/2" }), history, collections, tags);
    expect(fromArxiv.collections[0]).toMatchObject({ id: "ml", reason: "1 post from arxiv.org is here" });
    expect(fromArxiv.tags[0]).toMatchObject({ id: "t-ai", reason: "Used on 1 post from arxiv.org" });
    expect(suggestForPost(post({}), history, collections, tags).collections).toEqual([]);
  });

  it("matches collection and tag names mentioned in the title or description", () => {
    const s = suggestForPost(post({ title: "Pricing page teardown", description: "Lessons on growth loops" }), [], collections, tags);
    expect(s.collections[0]).toMatchObject({ id: "growth", reason: "Mentions “growth”" });
    expect(s.tags.map((t) => t.id)).toEqual(["t-pricing"]);
    // Short tag names like "AI" are too short to match by word.
    expect(suggestForPost(post({ title: "AI agents are here" }), [], collections, tags).tags).toEqual([]);
  });

  it("uses a collection's description only with two or more matching words", () => {
    expect(suggestForPost(post({ title: "Retention and pricing benchmarks" }), [], collections, []).collections[0]).toMatchObject({ id: "growth" });
    expect(suggestForPost(post({ title: "Retention benchmarks" }), [], collections, []).collections).toEqual([]);
  });

  it("ranks stronger evidence first and caps the list", () => {
    const history = [filed({ author_name: "Ana", collection_id: "hiring" })];
    const s = suggestForPost(post({ author_name: "Ana", title: "Machine learning for hiring" }), history, collections, tags);
    expect(s.collections.map((c) => c.id)).toEqual(["hiring", "ml"]);
    expect(s.collections.length).toBeLessThanOrEqual(2);
  });

  it("ignores collections or tags that no longer exist, and suggests nothing without evidence", () => {
    const s = suggestForPost(post({ author_name: "Ana" }), [filed({ author_name: "Ana", collection_id: "deleted", tag_ids: ["gone"] })], collections, tags);
    expect(s).toEqual({ collections: [], tags: [] });
  });
});
