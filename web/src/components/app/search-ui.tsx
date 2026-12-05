"use client";

import { useState, type FormEvent } from "react";
import { HelpCircle, SlidersHorizontal, X } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/input";
import { emptyQuery, formatSearchQuery, highlight, parseSearchQuery, type HasValue, type IsValue, type SearchQuery } from "@/lib/search-query";
import { useLibrary } from "./library-context";

/** Text with search matches wrapped in <mark>. */
export function Highlighted({ text, terms }: { text: string; terms: string[] }) {
  if (terms.length === 0) return <>{text}</>;
  return (
    <>
      {highlight(text, terms).map((s, i) =>
        s.hit ? (
          <mark key={i} className="rounded-sm bg-amber-200/70 px-0.5 text-inherit dark:bg-amber-400/30">
            {s.text}
          </mark>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}

type ListKey = "words" | "phrases" | "exclude" | "title" | "notes" | "authors" | "sites" | "tags" | "collections" | "is" | "has";

const CHIP_LABEL: Record<ListKey | "after" | "before", (v: string) => string> = {
  words: (v) => `“${v}”`,
  phrases: (v) => `exact “${v}”`,
  exclude: (v) => `not “${v}”`,
  title: (v) => `title: ${v}`,
  notes: (v) => `notes: ${v}`,
  authors: (v) => `author: ${v}`,
  sites: (v) => `site: ${v}`,
  tags: (v) => `#${v}`,
  collections: (v) => `in: ${v}`,
  is: (v) => ({ favorite: "favorites", archived: "archived", inbox: "in inbox", unsorted: "unsorted" })[v] ?? v,
  has: (v) => ({ notes: "has notes", tags: "has tags", description: "has description", author: "has author", shortlink: "saved from a short link" })[v] ?? v,
  after: (v) => `saved after ${v}`,
  before: (v) => `saved before ${v}`,
};

/** One removable chip per part of the search. */
export function SearchChips({ q, onChange }: { q: string; onChange: (next: string | null) => void }) {
  const parsed = parseSearchQuery(q);
  const chips: { key: string; label: string; remove: () => SearchQuery }[] = [];
  for (const key of Object.keys(CHIP_LABEL) as (ListKey | "after" | "before")[]) {
    if (key === "after" || key === "before") {
      const v = parsed[key];
      if (v) chips.push({ key, label: CHIP_LABEL[key](v), remove: () => ({ ...parsed, [key]: null }) });
      continue;
    }
    for (const v of parsed[key] as string[]) {
      chips.push({ key: `${key}:${v}`, label: CHIP_LABEL[key](v), remove: () => ({ ...parsed, [key]: (parsed[key] as string[]).filter((x) => x !== v) }) });
    }
  }
  return (
    <>
      {chips.map((c) => (
        <span key={c.key} className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-surface pl-2.5 pr-1 text-[13px] shadow-sm">
          {c.label}
          <button
            onClick={() => onChange(formatSearchQuery(c.remove()) || null)}
            aria-label={`Remove filter: ${c.label}`}
            className="rounded p-0.5 text-faint hover:bg-surface-2 hover:text-fg"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </span>
      ))}
      {parsed.warnings.map((w) => (
        <span key={w} role="note" className="text-xs text-[var(--warning)]">
          {w}
        </span>
      ))}
    </>
  );
}

const words = (s: string) => s.split(/\s+/).map((w) => w.trim().toLowerCase()).filter(Boolean);
const one = (s: string) => (s.trim() ? [s.trim().toLowerCase()] : []);

/** A form that builds the search text, for people who don't want to type operators. */
export function AdvancedSearchButton({ q, onSearch }: { q: string; onSearch: (next: string | null) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden /> Advanced
      </Button>
      {open && <AdvancedSearchDialog initial={q} onClose={() => setOpen(false)} onSearch={(next) => (setOpen(false), onSearch(next))} />}
    </>
  );
}

function AdvancedSearchDialog({ initial, onClose, onSearch }: { initial: string; onClose: () => void; onSearch: (next: string | null) => void }) {
  const { tags, collections } = useLibrary();
  const start = parseSearchQuery(initial);
  const [f, setF] = useState({
    words: start.words.join(" "),
    phrase: start.phrases[0] ?? "",
    exclude: start.exclude.join(" "),
    title: start.title.join(" "),
    notes: start.notes.join(" "),
    author: start.authors[0] ?? "",
    site: start.sites[0] ?? "",
    tag: start.tags[0] ?? "",
    collection: start.collections[0] ?? "",
    after: start.after ?? "",
    before: start.before ?? "",
    favorite: start.is.includes("favorite"),
    hasNotes: start.has.includes("notes"),
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  function submit(e: FormEvent) {
    e.preventDefault();
    const is: IsValue[] = [...start.is.filter((v) => v !== "favorite"), ...(f.favorite ? (["favorite"] as const) : [])];
    const has: HasValue[] = [...start.has.filter((v) => v !== "notes"), ...(f.hasNotes ? (["notes"] as const) : [])];
    const next: SearchQuery = {
      ...emptyQuery(),
      words: words(f.words),
      phrases: [...one(f.phrase), ...start.phrases.slice(1)],
      exclude: words(f.exclude),
      title: words(f.title),
      notes: words(f.notes),
      authors: [...one(f.author), ...start.authors.slice(1)],
      sites: [...one(f.site), ...start.sites.slice(1)],
      tags: [...one(f.tag), ...start.tags.slice(1)],
      collections: [...one(f.collection), ...start.collections.slice(1)],
      is,
      has,
      after: f.after || null,
      before: f.before || null,
    };
    onSearch(formatSearchQuery(next) || null);
  }

  return (
    <Dialog open onClose={onClose} title="Advanced search" description="Every field you fill in must match. You can also type these straight into the search box: see the examples under each field.">
      <form onSubmit={submit} className="space-y-3">
        <Field id="as-words" label="All of these words" hint="pricing growth">
          <Input id="as-words" value={f.words} onChange={(e) => set("words", e.target.value)} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="as-phrase" label="This exact phrase" hint={`"cold email"`}>
            <Input id="as-phrase" value={f.phrase} onChange={(e) => set("phrase", e.target.value)} />
          </Field>
          <Field id="as-exclude" label="None of these words" hint="-hiring">
            <Input id="as-exclude" value={f.exclude} onChange={(e) => set("exclude", e.target.value)} />
          </Field>
          <Field id="as-title" label="Title contains" hint="title:pricing">
            <Input id="as-title" value={f.title} onChange={(e) => set("title", e.target.value)} />
          </Field>
          <Field id="as-notes" label="My notes contain" hint="notes:idea">
            <Input id="as-notes" value={f.notes} onChange={(e) => set("notes", e.target.value)} />
          </Field>
          <Field id="as-author" label="Author" hint={`author:"Jane Doe"`}>
            <Input id="as-author" value={f.author} onChange={(e) => set("author", e.target.value)} />
          </Field>
          <Field id="as-site" label="Website" hint="site:arxiv.org">
            <Input id="as-site" value={f.site} onChange={(e) => set("site", e.target.value)} placeholder="example.com" />
          </Field>
          <Field id="as-tag" label="Tag" hint="tag:ai or #ai">
            <Select id="as-tag" value={f.tag} onChange={(e) => set("tag", e.target.value)}>
              <option value="">Any tag</option>
              {tags.map((t) => (
                <option key={t.id} value={t.name.toLowerCase()}>
                  #{t.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="as-collection" label="Collection" hint={`in:"Growth ideas"`}>
            <Select id="as-collection" value={f.collection} onChange={(e) => set("collection", e.target.value)}>
              <option value="">Any collection</option>
              {collections.map((c) => (
                <option key={c.id} value={c.name.toLowerCase()}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="as-after" label="Saved on or after" hint="after:2026-01-31">
            <Input id="as-after" type="date" value={f.after} onChange={(e) => set("after", e.target.value)} />
          </Field>
          <Field id="as-before" label="Saved on or before" hint="before:2026-12-31">
            <Input id="as-before" type="date" value={f.before} onChange={(e) => set("before", e.target.value)} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-4 pt-1 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={f.favorite} onChange={(e) => set("favorite", e.target.checked)} className="h-4 w-4" /> Favorites only <span className="text-[12px] text-faint">is:favorite</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={f.hasNotes} onChange={(e) => set("hasNotes", e.target.checked)} className="h-4 w-4" /> Has notes <span className="text-[12px] text-faint">has:notes</span>
          </label>
        </div>
        <div className="flex justify-end gap-2 pt-3">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit">Search</Button>
        </div>
      </form>
    </Dialog>
  );
}

function Field({ id, label, hint, children }: { id: string; label: string; hint: string; children: React.ReactNode }) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      {children}
      <p className="mt-0.5 font-mono text-[11px] text-faint">{hint}</p>
    </div>
  );
}

/** A compact list of the search operators. */
export function SearchTips() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1 text-xs text-muted hover:text-fg">
        <HelpCircle className="h-3.5 w-3.5" aria-hidden /> Search tips
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Search tips" description="Combine any of these in the search box. Words match titles, notes, descriptions, authors and links, including other forms of a word (experiment finds experiments).">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {[
            ["pricing growth", "both words"],
            [`"cold email"`, "exact phrase"],
            ["-hiring", "leave out"],
            ["title:pricing  notes:idea", "in the title / in your notes"],
            [`author:"Jane Doe"`, "by an author"],
            ["site:arxiv.org", "from a website"],
            ["tag:ai  #ai", "with a tag"],
            [`in:"Growth ideas"  in:unsorted`, "in a collection"],
            ["is:favorite  is:archived  is:inbox", "favorites, archive, inbox"],
            ["has:notes  has:tags  has:shortlink", "posts that have…"],
            ["after:2026-01-31  before:2026-12-31", "saved between dates"],
          ].map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="font-mono text-[12.5px]">{k}</dt>
              <dd className="text-muted">{v}</dd>
            </div>
          ))}
        </dl>
      </Dialog>
    </>
  );
}
