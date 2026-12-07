"use client";

import { useState } from "react";
import Link from "next/link";
import { Archive, Lock, NotebookPen, Search, SearchX, Users } from "lucide-react";
import type { NoteEntry } from "@/server/queries";
import { useUpdateParams } from "./post-list";
import { Highlighted } from "./search-ui";
import { SourceIcon } from "./source-badge";
import { buttonClasses } from "@/components/ui/button";
import { ColorDot, EmptyState } from "@/components/ui/misc";
import { isSource, sourceOfUrl } from "@/lib/source";
import { cn, pluralize, timeAgo } from "@/lib/utils";

export function NotesView({ notes, capped, q, kind, inWorkspace }: { notes: NoteEntry[]; capped: boolean; q: string; kind: "notes" | "private" | null; inWorkspace: boolean }) {
  const { update, pending } = useUpdateParams();
  const [value, setValue] = useState(q);
  const [synced, setSynced] = useState(q);
  if (synced !== q) {
    setSynced(q);
    setValue(q);
  }
  const terms = q ? [q.toLowerCase()] : [];
  const filtered = Boolean(q || kind);
  const kinds = [
    { value: null, label: "All" },
    { value: "private" as const, label: "Private" },
    { value: "notes" as const, label: "Team notes" },
  ];

  return (
    <div className={cn("transition-opacity", pending && "opacity-60")}>
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <form
          role="search"
          className="relative flex-1 sm:max-w-sm"
          onSubmit={(e) => {
            e.preventDefault();
            update({ q: value.trim() || null });
          }}
        >
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" aria-hidden />
          <input
            type="search"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Search your notes…"
            aria-label="Search your notes"
            maxLength={200}
            className="h-9 w-full rounded-lg border border-border-strong bg-surface pl-9 pr-3 text-sm shadow-sm placeholder:text-faint focus:border-accent focus:outline-none focus:ring-3 focus:ring-[var(--ring)]"
          />
        </form>
        {inWorkspace && (
          <div role="group" aria-label="Which notes" className="flex gap-1">
            {kinds.map((k) => (
              <button
                key={k.label}
                type="button"
                aria-pressed={kind === k.value}
                onClick={() => update({ kind: k.value })}
                className={cn(
                  "inline-flex h-8 items-center rounded-full border px-3 text-[13px] transition-colors",
                  kind === k.value ? "border-fg bg-fg text-bg" : "border-border bg-surface text-muted hover:border-border-strong hover:text-fg",
                )}
              >
                {k.label}
              </button>
            ))}
          </div>
        )}
        <p className="text-[13px] text-muted sm:ml-auto" aria-live="polite">
          {pluralize(notes.length, "note")}
          {q && (
            <>
              {" "}matching <span className="font-medium text-fg">“{q}”</span>
            </>
          )}
        </p>
      </div>

      {notes.length === 0 ? (
        filtered ? (
          <EmptyState
            icon={<SearchX className="h-5 w-5" />}
            title="No notes match"
            description="Try other words, or show all notes."
            action={
              <Link href="/notes" className={buttonClasses("outline")}>
                Show all notes
              </Link>
            }
          />
        ) : (
          <EmptyState
            icon={<NotebookPen className="h-5 w-5" />}
            title="No notes yet"
            description="Open anything in your library and write why it matters. Notes save as you type, and they stay even if the original post is deleted."
            action={
              <Link href="/posts" className={buttonClasses("primary")}>
                Go to your library
              </Link>
            }
          />
        )
      ) : (
        <ul className="space-y-3">
          {notes.map((n) => (
            <NoteCard key={`${n.kind}-${n.post.id}`} note={n} terms={terms} inWorkspace={inWorkspace} />
          ))}
        </ul>
      )}
      {capped && <p className="mt-6 text-center text-xs text-faint">Showing the most recent notes. Search to find older ones.</p>}
    </div>
  );
}

function NoteCard({ note, terms, inWorkspace }: { note: NoteEntry; terms: string[]; inWorkspace: boolean }) {
  const { post } = note;
  const source = isSource(post.source) ? post.source : sourceOfUrl(post.url);
  return (
    <li>
      <article className="group relative rounded-xl border border-border bg-surface p-4 shadow-sm transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-md">
        <div className="flex items-start gap-3">
          <SourceIcon source={source} className="mt-0.5 text-faint" />
          <div className="min-w-0 flex-1">
            <h2 className="text-[14px] font-medium leading-snug tracking-tight">
              <Link
                href={`/posts/${post.id}`}
                className="outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-[var(--ring)]"
              >
                <span className="line-clamp-1">{post.title}</span>
              </Link>
            </h2>
            <p className="mt-2 line-clamp-6 whitespace-pre-wrap text-[14px] leading-relaxed text-fg/90">
              <Highlighted text={note.body} terms={terms} />
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-faint">
              {inWorkspace &&
                (note.kind === "private" ? (
                  <span className="inline-flex items-center gap-1">
                    <Lock className="h-3 w-3" aria-hidden /> Private
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <Users className="h-3 w-3" aria-hidden /> Team notes
                  </span>
                ))}
              {post.collection && (
                <span className="inline-flex items-center gap-1.5">
                  {post.collection.icon ? <span>{post.collection.icon}</span> : <ColorDot color={post.collection.color} />}
                  {post.collection.name}
                </span>
              )}
              {post.is_archived && (
                <span className="inline-flex items-center gap-1">
                  <Archive className="h-3 w-3" aria-hidden /> Archived
                </span>
              )}
              <time dateTime={note.updatedAt} title={new Date(note.updatedAt).toLocaleString()} suppressHydrationWarning>
                {note.kind === "private" ? "edited" : "updated"} {timeAgo(note.updatedAt)}
              </time>
            </div>
          </div>
        </div>
      </article>
    </li>
  );
}
