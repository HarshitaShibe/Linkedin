/** Serialisers for "Export my data". Pure functions so they're unit-testable. */

export interface ExportPost {
  title: string;
  url: string;
  collection: string | null;
  tags: string[];
  author: string | null;
  description: string | null;
  notes: string | null;
  favorite: boolean;
  archived: boolean;
  saved_at: string;
  updated_at: string;
}

export interface ExportBundle {
  exported_at: string;
  app: string;
  account: { email: string | null };
  collections: { name: string; description: string | null; color: string; icon: string | null; created_at: string }[];
  tags: { name: string; color: string }[];
  posts: ExportPost[];
}

const CSV_COLUMNS: (keyof ExportPost)[] = ["title", "url", "collection", "tags", "author", "description", "notes", "favorite", "archived", "saved_at", "updated_at"];

/**
 * RFC 4180 cell + spreadsheet formula-injection guard: cells starting with
 * = + - @ (or tab/CR) are prefixed with an apostrophe so Excel/Sheets treat them as text.
 */
export function csvCell(value: unknown): string {
  let s = value === null || value === undefined ? "" : Array.isArray(value) ? value.join(", ") : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function postsToCsv(posts: ExportPost[]): string {
  const lines = [CSV_COLUMNS.join(",")];
  for (const p of posts) lines.push(CSV_COLUMNS.map((c) => csvCell(p[c])).join(","));
  // BOM so Excel opens UTF-8 (emoji, non-Latin titles) correctly.
  return "﻿" + lines.join("\r\n") + "\r\n";
}
