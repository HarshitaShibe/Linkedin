"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  Copy,
  ExternalLink,
  FolderInput,
  MoreHorizontal,
  Pencil,
  Star,
  StickyNote,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import type { PostWithRelations } from "@/server/queries";
import { deletePost, markOpened, movePost, setArchived, setFavorite } from "@/lib/actions/posts";
import { useLibrary } from "./library-context";
import { ColorDot, TagChip } from "@/components/ui/misc";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { cn, timeAgo } from "@/lib/utils";
import { linkInfo } from "@/lib/save-url";
import { excerpt } from "@/lib/search-query";
import { Highlighted } from "./search-ui";
import { SourceBadge } from "./source-badge";
import { isSource, sourceOfUrl } from "@/lib/source";
import { hasPreviewContent, parseStoredPreview } from "@/lib/link-preview";
import { PreviewFacts, PreviewImage } from "./resource-preview";

export function usePostActions(post: PostWithRelations) {
  const [pending, startTransition] = useTransition();
  const [optimisticFav, setOptimisticFav] = useState<boolean | null>(null);
  const isFavorite = optimisticFav ?? post.is_favorite;

  function run(fn: () => Promise<{ ok: boolean; error?: string; message?: string }>, onError?: () => void, silent = false) {
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) {
        onError?.();
        toast.error(res.error ?? "Something went wrong.");
      } else if (!silent && res.message) toast.success(res.message);
    });
  }

  return {
    pending,
    isFavorite,
    toggleFavorite: () => {
      const next = !isFavorite;
      setOptimisticFav(next);
      run(() => setFavorite(post.id, next), () => setOptimisticFav(null), true);
    },
    toggleArchive: () =>
      startTransition(async () => {
        const res = await setArchived(post.id, !post.is_archived);
        if (!res.ok) return void toast.error(res.error);
        toast.success(res.message, {
          action: { label: "Undo", onClick: () => void setArchived(post.id, post.is_archived) },
        });
      }),
    move: (collectionId: string | null) => run(() => movePost(post.id, collectionId)),
    remove: (onDone?: () => void) =>
      run(async () => {
        const res = await deletePost(post.id);
        if (res.ok) onDone?.();
        return res;
      }),
    copy: async () => {
      try {
        await navigator.clipboard.writeText(post.url);
        toast.success("Link copied");
      } catch {
        toast.error("Couldn't access the clipboard.");
      }
    },
    open: () => {
      window.open(post.url, "_blank", "noopener,noreferrer");
      void markOpened(post.id);
    },
  };
}

export function PostCard({
  post,
  showCollection = true,
  reorder,
  highlight = [],
  selection,
  compact = false,
}: {
  post: PostWithRelations;
  showCollection?: boolean;
  /** List view: one line of title, no description. */
  compact?: boolean;
  /** In select mode the whole card toggles a checkbox instead of opening the post. */
  selection?: { selected: boolean; onToggle: (shift: boolean) => void };
  reorder?: { onUp?: () => void; onDown?: () => void };
  /** Search terms to mark in the title and description, and to excerpt from notes. */
  highlight?: string[];
}) {
  const noteMatch = highlight.length ? excerpt(post.notes, highlight) : null;
  const actions = usePostActions(post);
  const { openEditPost, space } = useLibrary();
  const link = linkInfo(post.url);
  const source = isSource(post.source) ? post.source : sourceOfUrl(post.url);
  const parsedPreview = link.isLinkedIn ? null : parseStoredPreview(post.preview);
  const preview = hasPreviewContent(parsedPreview) ? parsedPreview : null;
  // Your own description comes first; otherwise the page's.
  const description = post.description || preview?.description || null;

  const meta = (
    <div className={cn("flex min-w-0 items-center gap-2 text-xs text-faint", !compact && "mb-1.5")}>
      <SourceBadge source={source} host={link.host} className="max-w-[45%] text-muted" />
      {post.author_name && (
        <>
          <span aria-hidden>·</span>
          <span className="truncate">{post.author_name}</span>
        </>
      )}
      <span aria-hidden>·</span>
      <time className="shrink-0" dateTime={post.created_at} title={new Date(post.created_at).toLocaleString()} suppressHydrationWarning>
        {timeAgo(post.created_at)}
      </time>
    </div>
  );

  const title = (
    <h3 className={cn("font-medium leading-snug tracking-tight", compact ? "text-[14px]" : "text-[15px]")}>
      <Link
        href={`/posts/${post.id}`}
        className={cn(
          "outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-[var(--ring)]",
          compact ? "after:rounded-[inherit]" : "after:rounded-xl",
        )}
      >
        <span className={compact ? "line-clamp-1" : "line-clamp-2"}>
          <Highlighted text={post.title} terms={highlight} />
        </span>
      </Link>
    </h3>
  );

  const maxTags = compact ? 2 : 4;
  const chips = (
    <>
      {showCollection && post.collection && (
        <Link
          href={`/collections/${post.collection.id}`}
          className="relative z-10 inline-flex h-5 max-w-44 items-center gap-1.5 truncate rounded-md border border-border px-1.5 text-[11.5px] text-muted transition-colors hover:border-border-strong hover:text-fg"
        >
          {post.collection.icon ? <span className="leading-none">{post.collection.icon}</span> : <ColorDot color={post.collection.color} />}
          <span className="truncate">{post.collection.name}</span>
        </Link>
      )}
      {post.tags.slice(0, maxTags).map((t) => (
        <Link key={t.id} href={`/posts?tag=${t.id}`} className="relative z-10">
          <TagChip name={t.name} color={t.color} />
        </Link>
      ))}
      {post.tags.length > maxTags && <span className="text-xs text-faint">+{post.tags.length - maxTags}</span>}
      {post.notes && (
        <span className="inline-flex items-center gap-1 text-xs text-faint" title="Has notes">
          <StickyNote className="h-3 w-3" aria-hidden />
          <span className="sr-only">Has notes</span>
        </span>
      )}
    </>
  );

  const toolbar = (
    <div
      className={cn(
        "relative z-10 shrink-0 items-center gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100",
        // List rows on phones: tap the row to open it; its page has every action.
        compact ? "hidden sm:flex" : "flex",
      )}
    >
      {reorder && space.canEdit && (
        <>
          <IconButton label="Move up" onClick={reorder.onUp} disabled={!reorder.onUp}>
            <ArrowUp className="h-3.5 w-3.5" />
          </IconButton>
          <IconButton label="Move down" onClick={reorder.onDown} disabled={!reorder.onDown}>
            <ArrowDown className="h-3.5 w-3.5" />
          </IconButton>
        </>
      )}
      <IconButton label="Copy link" onClick={actions.copy}>
        <Copy className="h-3.5 w-3.5" />
      </IconButton>
      <IconButton label={link.isLinkedIn ? "Open on LinkedIn" : `Open on ${link.host}`} onClick={actions.open}>
        <ExternalLink className="h-3.5 w-3.5" />
      </IconButton>
      {space.canEdit && <PostMenu post={post} actions={actions} onEdit={() => openEditPost(post)} />}
    </div>
  );

  const star = space.canEdit && (
    <button
      onClick={actions.toggleFavorite}
      aria-pressed={actions.isFavorite}
      aria-label={actions.isFavorite ? "Remove from favorites" : "Add to favorites"}
      className={cn(
        "relative z-10 shrink-0 rounded-md p-1.5 text-faint transition-colors hover:bg-surface-2 hover:text-amber-500",
        !compact && "-mr-1 -mt-1",
        actions.isFavorite && "text-amber-500",
      )}
    >
      <Star className={cn("h-4 w-4 transition-transform active:scale-90", actions.isFavorite && "fill-current")} />
    </button>
  );

  const checkbox = selection && (
    <label
      className="absolute inset-0 z-20 cursor-pointer rounded-[inherit]"
      onClick={(e) => {
        // Let the checkbox handle its own clicks; route other clicks on the card to it.
        if ((e.target as HTMLElement).tagName !== "INPUT") {
          e.preventDefault();
          selection.onToggle(e.shiftKey);
        }
      }}
    >
      <input
        type="checkbox"
        checked={selection.selected}
        onChange={(e) => selection.onToggle((e.nativeEvent as MouseEvent).shiftKey ?? false)}
        aria-label={`Select “${post.title}”`}
        className={cn("absolute left-3.5 h-4 w-4 cursor-pointer accent-[var(--accent)]", compact ? "top-1/2 -translate-y-1/2" : "top-[18px]")}
      />
    </label>
  );

  if (compact) {
    return (
      <article
        className={cn(
          "group relative flex items-center gap-3 px-4 py-2.5 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-surface-2/60",
          actions.pending && "opacity-70",
          selection && "pl-10",
          selection?.selected && "bg-accent-soft hover:bg-accent-soft",
        )}
      >
        {checkbox}
        <div className="min-w-0 flex-1">
          {title}
          <div className="mt-0.5">{meta}</div>
          {preview && <PreviewFacts preview={preview} host={link.host} className="mt-0.5 hidden sm:block" />}
          {noteMatch && (
            <p className="mt-1 line-clamp-1 text-[12.5px] text-muted">
              <span className="font-medium text-faint">In your notes: </span>
              <Highlighted text={noteMatch} terms={highlight} />
            </p>
          )}
        </div>
        <div className="hidden max-w-[38%] shrink-0 flex-wrap items-center justify-end gap-1.5 md:flex">{chips}</div>
        {toolbar}
        {star}
      </article>
    );
  }

  return (
    <article
      className={cn(
        "group relative flex flex-col rounded-xl border border-border bg-surface p-4 shadow-sm transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-md",
        actions.pending && "opacity-70",
        selection && "pl-10",
        selection?.selected && "border-[var(--accent)] ring-1 ring-[var(--accent)] hover:border-[var(--accent)]",
      )}
    >
      {checkbox}
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {meta}
          {title}
          {preview && <PreviewFacts preview={preview} host={link.host} className="mt-0.5" />}
          {description && (
            <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-muted">
              <Highlighted text={description} terms={highlight} />
            </p>
          )}
          {noteMatch && (
            <p className="mt-1.5 line-clamp-2 text-[12.5px] text-muted">
              <span className="font-medium text-faint">In your notes: </span>
              <Highlighted text={noteMatch} terms={highlight} />
            </p>
          )}
        </div>
        {preview?.image && <PreviewImage preview={preview} className="mt-0.5" />}
        {star}
      </div>

      <div className="mt-3 flex items-center gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">{chips}</div>
        {toolbar}
      </div>
    </article>
  );
}

function IconButton({ label, onClick, disabled, children }: { label: string; onClick?: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} className="rounded-md p-1.5 text-faint hover:bg-surface-2 hover:text-fg disabled:opacity-30">
      {children}
    </button>
  );
}

export function PostMenu({
  post,
  actions,
  onEdit,
  onDeleted,
  align = "right",
}: {
  post: PostWithRelations;
  actions: ReturnType<typeof usePostActions>;
  onEdit: () => void;
  onDeleted?: () => void;
  align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { collections } = useLibrary();

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) {
        setOpen(false);
        setMoveOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        setMoveOpen(false);
      }
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    setMoveOpen(false);
  };

  return (
    <div className="relative" ref={ref}>
      <IconButton label="More actions" onClick={() => setOpen((v) => !v)}>
        <MoreHorizontal className="h-4 w-4" />
      </IconButton>
      {open && (
        <div role="menu" className={cn("absolute top-full z-30 mt-1 w-52 rounded-xl border border-border bg-surface p-1 shadow-md animate-pop-in", align === "right" ? "right-0" : "left-0")}>
          {!moveOpen ? (
            <>
              <MenuItem icon={<Pencil />} onClick={() => (close(), onEdit())}>Edit</MenuItem>
              <MenuItem icon={<FolderInput />} onClick={() => setMoveOpen(true)}>Move to…</MenuItem>
              <MenuItem icon={post.is_archived ? <ArchiveRestore /> : <Archive />} onClick={() => (close(), actions.toggleArchive())}>
                {post.is_archived ? "Restore" : "Archive"}
              </MenuItem>
              <div className="my-1 h-px bg-border" />
              <MenuItem icon={<Trash2 />} danger onClick={() => (close(), setConfirmDelete(true))}>
                Delete
              </MenuItem>
            </>
          ) : (
            <div className="max-h-64 overflow-auto">
              <p className="px-2 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-faint">Move to</p>
              <MenuItem icon={<span className="h-2 w-2 rounded-full border border-faint" />} onClick={() => (close(), actions.move(null))} disabled={!post.collection_id}>
                Unsorted
              </MenuItem>
              {collections.map((c) => (
                <MenuItem key={c.id} icon={c.icon ? <span>{c.icon}</span> : <ColorDot color={c.color} />} onClick={() => (close(), actions.move(c.id))} disabled={post.collection_id === c.id}>
                  {c.name}
                </MenuItem>
              ))}
            </div>
          )}
        </div>
      )}
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Delete this post?"
        description={`“${post.title}” and its notes will be permanently removed. The LinkedIn post itself isn't affected.`}
        confirmLabel="Delete post"
        onConfirm={() => {
          setConfirmDelete(false);
          actions.remove(onDeleted);
        }}
      />
    </div>
  );
}

function MenuItem({ icon, children, onClick, danger, disabled }: { icon: React.ReactNode; children: React.ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button
      role="menuitem"
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] text-fg hover:bg-surface-2 disabled:opacity-40 [&_svg]:h-3.5 [&_svg]:w-3.5 [&_svg]:text-faint",
        danger && "text-danger [&_svg]:text-danger hover:bg-danger-soft",
      )}
    >
      <span className="flex w-4 items-center justify-center">{icon}</span>
      <span className="truncate">{children}</span>
    </button>
  );
}
