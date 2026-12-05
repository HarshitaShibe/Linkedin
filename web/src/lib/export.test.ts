import { describe, expect, it } from "vitest";
import { csvCell, postsToCsv, type ExportPost } from "./export";

describe("csvCell", () => {
  it("quotes commas, quotes and newlines", () => {
    expect(csvCell('a "quoted", value')).toBe('"a ""quoted"", value"');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(["ai", "rag"])).toBe('"ai, rag"');
    expect(csvCell(true)).toBe("true");
  });
  it("neutralises spreadsheet formulas", () => {
    expect(csvCell("=HYPERLINK(\"http://evil\")")).toBe("\"'=HYPERLINK(\"\"http://evil\"\")\"");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-2")).toBe("'-2");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
  });
});

describe("postsToCsv", () => {
  it("writes a BOM, header and one row per post", () => {
    const p: ExportPost = {
      title: "Pricing, lessons",
      url: "https://www.linkedin.com/feed/update/urn:li:activity:1/",
      collection: "💡 Ideas",
      tags: ["pricing", "saas"],
      author: null,
      description: null,
      notes: "=cmd",
      favorite: true,
      archived: false,
      saved_at: "2026-12-05T10:00:00Z",
      updated_at: "2026-12-05T10:00:00Z",
    };
    const csv = postsToCsv([p]);
    expect(csv.startsWith("﻿title,url,collection,tags,")).toBe(true);
    const rows = csv.trim().split("\r\n");
    expect(rows).toHaveLength(2);
    expect(rows[1]).toBe('"Pricing, lessons",https://www.linkedin.com/feed/update/urn:li:activity:1/,💡 Ideas,"pricing, saas",,,\'=cmd,true,false,2026-12-05T10:00:00Z,2026-12-05T10:00:00Z');
  });
});
