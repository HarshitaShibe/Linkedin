"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CheckSquare, ChevronLeft, ChevronRight, Inbox, LayoutGrid, Plus, Rows3, SearchX, X } from "lucide-react";
import { toast } from "sonner";
import type { PostWithRelations } from "@/server/queries";
import { setPostPosition } from "@/lib/actions/posts";
import { PostCard } from "./post-card";
import { PreviewBackfill } from "./resource-preview";
import { BulkBar } from "./bulk-bar";
import { useLibrary } from "./library-context";
import { Button, buttonClasses } from "@/components/ui/button";
import { EmptyState, TagChip } from "@/components/ui/misc";
import { Select } from "@/components/ui/input";
import { SORTS, type SortKey } from "@/lib/validation";
import { highlightTerms, parseSearchQuery } from "@/lib/search-query";
import { AdvancedSearchButton, SearchChips, SearchTips } from "./search-ui";
import { cn, pluralize } from "@/lib/utils";
import { SOURCES, SOURCE_LABELS, isSource } from "@/lib/source";
import { SourceIcon } from "./source-badge";
import { VIEW_COOKIE, parseLibraryView, type LibraryView } from "@/lib/library-view";

/* Grid or list view (see lib/library-view.ts). */
const viewListeners = new Set<() => void>();
function subscribeView(cb: () => void) {
  viewListeners.add(cb);
  return () => void viewListeners.delete(cb);
}
function readView(): LibraryView {
  const match = document.cookie.split("; ").find((c) => c.startsWith(`${VIEW_COOKIE}=`));
  return parseLibraryView(match?.slice(VIEW_COOKIE.length + 1));
}
export function useLibraryView(initial: LibraryView): [LibraryView, (v: LibraryView) => void] {
  const view = useSyncExternalStore(subscribeView, readView, () => initial);
  const set = (v: LibraryView) => {
    document.cookie = `${VIEW_COOKIE}=${v}; path=/; max-age=31536000; samesite=lax`;
    viewListeners.forEach((cb) => cb());
  };
  return [view, set];
}

function ViewToggle({ initial }: { initial: LibraryView }) {
  const [view, setView] = useLibraryView(initial);
  const options = [
    { value: "grid" as const, label: "Grid view", icon: LayoutGrid },
    { value: "list" as const, label: "List view", icon: Rows3 },
  ];
  return (
    <div role="group" aria-label="Layout" className="inline-flex h-8 items-center rounded-lg border border-border-strong bg-surface p-0.5 shadow-sm">
      {options.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={view === value}
          aria-label={label}
          title={label}
          onClick={() => setView(value)}
          className={cn(
            "flex h-6 w-7 items-center justify-center rounded-md text-faint transition-colors hover:text-fg",
            view === value && "bg-surface-3 text-fg",
          )}
        >
          <Icon className="h-3.5 w-3.5" aria-hidden />
        </button>
      ))}
    </div>
  );
}

/** All · LinkedIn · Articles & links · Papers · GitHub · YouTube */
export function SourceFilter() {
  const { update, sp, pending } = useUpdateParams();
  const raw = sp.get("source");
  const active = isSource(raw) ? raw : null;
  const items = [{ value: null, label: "All" }, ...SOURCES.map((s) => ({ value: s, label: SOURCE_LABELS[s] }))];
  return (
    <div role="group" aria-label="Filter by source" className={cn("-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none]", pending && "opacity-60")}>
      {items.map(({ value, label }) => {
        const on = active === value;
        return (
          <button
            key={label}
            type="button"
            aria-pressed={on}
            onClick={() => update({ source: value })}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors",
              on ? "border-fg bg-fg text-bg" : "border-border bg-surface text-muted hover:border-border-strong hover:text-fg",
            )}
          >
            {value && <SourceIcon source={value} className="h-3 w-3" />}
            {label}
          </button>
        );
      })}
    </div>
  );
}

const SORT_LABELS: Record<SortKey, string> = {
  newest: "Newest first",
  oldest: "Oldest first",
  updated: "Recently updated",
  title: "Title A–Z",
  custom: "Custom order",
  recently_opened: "Recently opened",
  relevance: "Best match",
};

export function useUpdateParams() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, startTransition] = useTransition();
  function update(patch: Record<string, string | null>) {
    const params = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") params.delete(k);
      else params.set(k, v);
    }
    if (!("page" in patch)) params.delete("page");
    const qs = params.toString();
    startTransition(() => router.push(qs ? `${pathname}?${qs}` : pathname));
  }
  return { update, pending, sp };
}

export function FilterBar({ total, hideCollectionFilter, view = "grid" }: { total: number; hideCollectionFilter?: boolean; view?: LibraryView }) {
  const { update, pending, sp } = useUpdateParams();
  const { tags, collections } = useLibrary();
  const q = sp.get("q");
  const hasText = q ? highlightTerms(parseSearchQuery(q)).length > 0 : false;
  const defaultSort: SortKey = hasText ? "relevance" : "newest";
  const sort = (sp.get("sort") as SortKey) || defaultSort;
  const activeTagIds = (sp.get("tag") ?? "").split(",").filter(Boolean);
  const activeTags = tags.filter((t) => activeTagIds.includes(t.id));
  const collection = sp.get("collection");

  return (
    <div className={cn("mb-5 space-y-3 transition-opacity", pending && "opacity-60")}>
      <SourceFilter />
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-[13px] text-muted" aria-live="polite">
          {pluralize(total, "item")}
          {q && (
            <>
              {" "}matching <span className="font-medium text-fg">“{q}”</span>
            </>
          )}
        </p>
        {!hideCollectionFilter && (
          <Select aria-label="Filter by collection" className="h-8 w-auto min-w-36 text-[13px]" value={collection ?? ""} onChange={(e) => update({ collection: e.target.value || null })}>
            <option value="">All collections</option>
            <option value="none">Unsorted</option>
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        )}
        <Select aria-label="Filter by tag" className="h-8 w-auto min-w-28 text-[13px]" value="" onChange={(e) => e.target.value && update({ tag: [...activeTagIds, e.target.value].join(",") })}>
          <option value="">{activeTagIds.length ? "Add tag…" : "Any tag"}</option>
          {tags
            .filter((t) => !activeTagIds.includes(t.id))
            .map((t) => (
              <option key={t.id} value={t.id}>
                #{t.name}
              </option>
            ))}
        </Select>
        <Select aria-label="Sort posts" className="h-8 w-auto text-[13px]" value={sort} onChange={(e) => update({ sort: e.target.value === defaultSort ? null : e.target.value })}>
          {SORTS.filter((s) => s !== "relevance" || hasText).map((s) => (
            <option key={s} value={s}>
              {SORT_LABELS[s]}
            </option>
          ))}
        </Select>
        <AdvancedSearchButton q={q ?? ""} onSearch={(next) => update({ q: next, sort: null })} />
        <ViewToggle initial={view} />
      </div>
      {(q || activeTags.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {q && <SearchChips q={q} onChange={(next) => update({ q: next })} />}
          {activeTags.map((t) => (
            <FilterPill key={t.id} label={`Tag ${t.name}`} onRemove={() => update({ tag: activeTagIds.filter((id) => id !== t.id).join(",") || null })}>
              <TagChip name={t.name} color={t.color} className="h-auto bg-transparent px-0" />
            </FilterPill>
          ))}
          <button className="ml-1 text-xs text-muted hover:text-fg" onClick={() => update({ q: null, tag: null })}>
            Clear filters
          </button>
          {activeTags.length > 1 && <span className="text-xs text-faint">· showing posts with any of these tags</span>}
          <span className="ml-auto">
            <SearchTips />
          </span>
        </div>
      )}
    </div>
  );
}

function FilterPill({ children, onRemove, label }: { children: React.ReactNode; onRemove: () => void; label: string }) {
  return (
    <span className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-surface pl-2.5 pr-1 text-[13px] shadow-sm">
      {children}
      <button onClick={onRemove} aria-label={`Remove filter: ${label}`} className="rounded p-0.5 text-faint hover:bg-surface-2 hover:text-fg">
        <X className="h-3.5 w-3.5" />
      </button>
    </span>
  );
}

export function PostGrid({
  posts,
  page,
  pageCount,
  showCollection = true,
  emptyState,
  view: initialView = "grid",
}: {
  view?: LibraryView;
  posts: PostWithRelations[];
  page: number;
  pageCount: number;
  showCollection?: boolean;
  emptyState: React.ReactNode;
}) {
  const { update, sp } = useUpdateParams();
  const isCustom = sp.get("sort") === "custom";
  const terms = highlightTerms(parseSearchQuery(sp.get("q")));
  const [, startTransition] = useTransition();
  const { space } = useLibrary();
  const [view] = useLibraryView(initialView);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const anchor = useRef<number | null>(null);

  useEffect(() => {
    if (!selecting) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("[role=dialog]")) exitSelect();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selecting]);

  function exitSelect() {
    setSelecting(false);
    setSelected(new Set());
    anchor.current = null;
  }

  /** Click toggles one post; Shift+click selects the range from the last click. */
  function toggle(index: number, shift: boolean) {
    const id = posts[index].id;
    setSelected((s) => {
      const next = new Set(s);
      if (shift && anchor.current !== null) {
        const [a, b] = [Math.min(anchor.current, index), Math.max(anchor.current, index)];
        for (let i = a; i <= b; i++) next.add(posts[i].id);
      } else if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    anchor.current = index;
  }

  const allSelected = posts.length > 0 && posts.every((p) => selected.has(p.id));

  function moveTo(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= posts.length) return;
    // New position sits beyond the neighbour we're swapping with (fractional indexing).
    const neighbour = posts[target];
    const beyond = posts[target + dir];
    const pos = beyond ? (neighbour.position + beyond.position) / 2 : neighbour.position + dir;
    startTransition(async () => {
      const res = await setPostPosition(posts[index].id, pos);
      if (!res.ok) toast.error(res.error);
    });
  }

  if (posts.length === 0) return <>{emptyState}</>;

  return (
    <>
      {space.canEdit && (
        <div className="-mt-2 mb-3 flex min-h-8 items-center justify-end gap-3 text-[13px]">
          {selecting ? (
            <>
              <button type="button" className="text-muted hover:text-fg" onClick={() => setSelected(allSelected ? new Set() : new Set(posts.map((p) => p.id)))}>
                {allSelected ? "Clear selection" : `Select all ${posts.length} shown`}
              </button>
              <span className="text-faint">Shift+click selects a range · Esc to stop</span>
            </>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setSelecting(true)}>
              <CheckSquare className="h-3.5 w-3.5" aria-hidden /> Select
            </Button>
          )}
        </div>
      )}
      <div
        className={cn(
          view === "list" ? "divide-y divide-border rounded-xl border border-border bg-surface shadow-sm" : "grid gap-3 md:grid-cols-2",
          selecting && "mb-24",
        )}
      >
        {posts.map((p, i) => (
          <PostCard
            key={p.id}
            post={p}
            showCollection={showCollection}
            compact={view === "list"}
            highlight={terms}
            selection={selecting ? { selected: selected.has(p.id), onToggle: (shift) => toggle(i, shift) } : undefined}
            reorder={!selecting && isCustom ? { onUp: i > 0 ? () => moveTo(i, -1) : undefined, onDown: i < posts.length - 1 ? () => moveTo(i, 1) : undefined } : undefined}
          />
        ))}
      </div>
      <PreviewBackfill posts={posts} />
      {selecting && <BulkBar selected={posts.filter((p) => selected.has(p.id))} onDone={() => setSelected(new Set())} onExit={exitSelect} />}
      {pageCount > 1 && (
        <nav className="mt-8 flex items-center justify-center gap-2" aria-label="Pagination">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => update({ page: page - 1 > 1 ? String(page - 1) : null })}>
            <ChevronLeft className="h-4 w-4" /> Previous
          </Button>
          <span className="px-2 text-[13px] tabular-nums text-muted">
            Page {page} of {pageCount}
          </span>
          <Button variant="outline" size="sm" disabled={page >= pageCount} onClick={() => update({ page: String(page + 1) })}>
            Next <ChevronRight className="h-4 w-4" />
          </Button>
        </nav>
      )}
    </>
  );
}

export function PostsEmptyState({ filtered, archived, collectionId }: { filtered: boolean; archived?: boolean; collectionId?: string }) {
  const { openNewPost } = useLibrary();
  const pathname = usePathname();
  if (filtered)
    return (
      <EmptyState
        icon={<SearchX className="h-5 w-5" />}
        title="No matching posts"
        description="Try a different search term, or remove some filters."
        action={
          <Link href={pathname} className={buttonClasses("outline")}>
            Clear filters
          </Link>
        }
      />
    );
  if (archived) return <EmptyState icon={<Inbox className="h-5 w-5" />} title="Archive is empty" description="Archive posts you're done with to keep your library focused. They stay searchable here." />;
  return (
    <EmptyState
      icon={<Inbox className="h-5 w-5" />}
      title={collectionId ? "This collection is empty" : "Your library is empty"}
      description="Save a LinkedIn post (••• → Copy link to post) or any web link here with your own notes and tags. With the browser extension, right-click any link → Save to Postshelf."
      action={
        <Button onClick={() => openNewPost({ collectionId: collectionId ?? null })}>
          <Plus className="h-4 w-4" /> Save your first post
        </Button>
      }
    />
  );
}
