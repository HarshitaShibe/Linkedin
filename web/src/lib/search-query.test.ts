import { describe, expect, it } from "vitest";
import { emptyQuery, excerpt, formatSearchQuery, hasCriteria, highlight, parseSearchQuery } from "./search-query";

describe("parseSearchQuery", () => {
  it("plain words, phrases and exclusions", () => {
    const q = parseSearchQuery(`Pricing "cold email" -hiring -"job post" growth`);
    expect(q.words).toEqual(["pricing", "growth"]);
    expect(q.phrases).toEqual(["cold email"]);
    expect(q.exclude).toEqual(["hiring", "job post"]);
  });

  it("field operators, aliases and quoted values", () => {
    const q = parseSearchQuery(`author:"Jane Doe" by:lenny title:pricing notes:idea note:todo site:https://www.arxiv.org/abs domain:github.com tag:AI #ml in:"Growth ideas" collection:hiring`);
    expect(q.authors).toEqual(["jane doe", "lenny"]);
    expect(q.title).toEqual(["pricing"]);
    expect(q.notes).toEqual(["idea", "todo"]);
    expect(q.sites).toEqual(["arxiv.org", "github.com"]);
    expect(q.tags).toEqual(["ai", "ml"]);
    expect(q.collections).toEqual(["growth ideas", "hiring"]);
    expect(q.words).toEqual([]);
  });

  it("is:, has: and dates, with warnings for bad values", () => {
    const q = parseSearchQuery("is:fav is:inbox in:unsorted has:notes has:short after:2026-01-31 before:2026-13-01 is:shiny has:");
    expect(q.is).toEqual(["favorite", "inbox", "unsorted"]);
    expect(q.has).toEqual(["notes", "shortlink"]);
    expect(q.after).toBe("2026-01-31");
    expect(q.before).toBeNull();
    expect(q.warnings).toHaveLength(3);
  });

  it("unknown operators and URLs stay as text; never throws", () => {
    expect(parseSearchQuery("https://example.com/x").words).toEqual(["https://example.com/x"]);
    expect(parseSearchQuery("ratio:3").words).toEqual(["ratio:3"]);
    expect(parseSearchQuery(`"unclosed phrase`).phrases).toEqual(["unclosed phrase"]);
    expect(parseSearchQuery(`""`)).toEqual(emptyQuery());
    expect(() => parseSearchQuery("-:: :: \"\" - #")).not.toThrow();
  });

  it("round-trips through formatSearchQuery", () => {
    const text = `pricing "cold email" -hiring author:"jane doe" site:arxiv.org tag:ai in:"growth ideas" is:favorite has:notes after:2026-01-31`;
    const q = parseSearchQuery(text);
    expect(formatSearchQuery(q)).toBe(text);
    expect(parseSearchQuery(formatSearchQuery(q))).toEqual(q);
  });

  it("knows whether there is anything to search", () => {
    expect(hasCriteria(parseSearchQuery("  "))).toBe(false);
    expect(hasCriteria(parseSearchQuery("is:favorite"))).toBe(true);
  });
});

describe("highlighting", () => {
  it("marks matches case-insensitively, longest first, escaping regex characters", () => {
    expect(highlight("Pricing and price (c++)", ["price", "pricing", "c++"])).toEqual([
      { text: "Pricing", hit: true },
      { text: " and ", hit: false },
      { text: "price", hit: true },
      { text: " (", hit: false },
      { text: "c++", hit: true },
      { text: ")", hit: false },
    ]);
    expect(highlight("nothing", [])).toEqual([{ text: "nothing", hit: false }]);
  });
  it("excerpts around the first match", () => {
    const long = `${"a ".repeat(60)}the key insight is here${" b".repeat(60)}`;
    const e = excerpt(long, ["insight"], 10)!;
    expect(e).toMatch(/^….*insight.*…$/);
    expect(e.length).toBeLessThan(40);
    expect(excerpt("no match", ["zzz"])).toBeNull();
  });
});
