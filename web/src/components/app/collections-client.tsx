"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FolderPlus, Folder, Globe, Lock, Pencil, Pin, PinOff, Plus, Share2, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import type { CollectionSharing, CollectionWithCount } from "@/server/queries";
import type { Tables } from "@/lib/types/database";
import { deleteCollection, setCollectionPinned } from "@/lib/actions/collections";
import { CollectionFormDialog } from "./collection-form-dialog";
import { ShareDialog } from "./share-dialog";
import { useLibrary } from "./library-context";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { ColorDot, EmptyState } from "@/components/ui/misc";
import { COLOR_DOT, asColor } from "@/lib/colors";
import { cn, pluralize, timeAgo } from "@/lib/utils";

export function NewCollectionButton() {
  const [open, setOpen] = useState(false);
  const { space } = useLibrary();
  if (!space.canEdit) return null;
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <FolderPlus className="h-4 w-4" aria-hidden /> New collection
      </Button>
      <CollectionFormDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function CollectionsGrid({ collections }: { collections: CollectionWithCount[] }) {
  const [open, setOpen] = useState(false);
  if (collections.length === 0)
    return (
      <>
        <EmptyState
          icon={<Folder className="h-5 w-5" />}
          title="No collections yet"
          description="Create collections like “Hiring”, “Growth ideas” or “Career advice” and file posts into them."
          action={
            <Button onClick={() => setOpen(true)}>
              <Plus className="h-4 w-4" /> Create a collection
            </Button>
          }
        />
        <CollectionFormDialog open={open} onClose={() => setOpen(false)} />
      </>
    );
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {collections.map((c) => (
        <div key={c.id} className="relative">
        <Link href={`/collections/${c.id}`} className="group relative block h-full overflow-hidden rounded-xl border border-border bg-surface p-4 pr-11 shadow-sm transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-md">
          <span aria-hidden className={cn("absolute inset-x-0 top-0 h-0.5 opacity-70", COLOR_DOT[asColor(c.color)])} />
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-2 text-lg">{c.icon || <ColorDot color={c.color} className="h-3 w-3" />}</span>
            <div className="min-w-0">
              <h2 className="truncate text-[15px] font-medium tracking-tight">{c.name}</h2>
              <p className="flex items-center gap-2 text-xs text-faint">
                {pluralize(c.post_count, "post")}
                {c.sharing && <SharingBadge sharing={c.sharing} compact />}
              </p>
            </div>
          </div>
          {c.description && <p className="mt-3 line-clamp-2 text-[13px] text-muted">{c.description}</p>}
          <p className="mt-3 text-xs text-faint">{c.last_accessed_at ? `Opened ${timeAgo(c.last_accessed_at)}` : `Created ${timeAgo(c.created_at)}`}</p>
        </Link>
        <PinButton collectionId={c.id} name={c.name} pinned={Boolean(c.pinned_at)} className="absolute right-2.5 top-2.5" />
        </div>
      ))}
    </div>
  );
}

/** Pin for yourself: pinned collections come first on the Overview, in the sidebar and here. */
export function PinButton({ collectionId, name, pinned, className, withLabel = false }: { collectionId: string; name: string; pinned: boolean; className?: string; withLabel?: boolean }) {
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const on = optimistic ?? pinned;

  function toggle() {
    const next = !on;
    setOptimistic(next);
    startTransition(async () => {
      const res = await setCollectionPinned(collectionId, next);
      if (!res.ok) {
        setOptimistic(null);
        return void toast.error(res.error);
      }
      toast.success(next ? `Pinned ${name}` : `Unpinned ${name}`);
      router.refresh();
    });
  }

  const label = on ? `Unpin ${name}` : `Pin ${name}`;
  return withLabel ? (
    <Button variant="outline" onClick={toggle} disabled={pending} aria-pressed={on} aria-label={label}>
      {on ? <PinOff className="h-4 w-4" aria-hidden /> : <Pin className="h-4 w-4" aria-hidden />}
      {on ? "Unpin" : "Pin"}
    </Button>
  ) : (
    <button
      type="button"
      onClick={toggle}
      disabled={pending}
      aria-pressed={on}
      aria-label={label}
      title={on ? "Unpin" : "Pin to the top"}
      className={cn("rounded-md p-1.5 transition-colors hover:bg-surface-2", on ? "text-fg" : "text-faint hover:text-fg", className)}
    >
      <Pin className={cn("h-4 w-4", on && "rotate-45 fill-current")} aria-hidden />
    </button>
  );
}

/** Who else can see a personal collection, in plain words. */
export function SharingBadge({ sharing, compact = false }: { sharing: CollectionSharing; compact?: boolean }) {
  const parts: string[] = [];
  if (sharing.link) parts.push("anyone with the link");
  if (sharing.people) parts.push(pluralize(sharing.people, "person", "people"));
  const shared = parts.length > 0;
  const Icon = sharing.link ? Globe : shared ? Users : Lock;
  const label = shared ? `Shared with ${parts.join(" and ")}` : "Private";
  const pending = sharing.pending ? ` · ${pluralize(sharing.pending, "invite")} pending` : "";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] font-medium",
        shared ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "bg-surface-2 text-muted",
      )}
      title={label + pending}
    >
      <Icon className="h-3 w-3" aria-hidden />
      {compact ? (
        <>
          <span aria-hidden>{shared ? "Shared" : "Private"}</span>
          <span className="sr-only">{label + pending}</span>
        </>
      ) : (
        label + pending
      )}
    </span>
  );
}

export function CollectionHeader({ collection, total }: { collection: Tables<"collections"> & { sharing?: CollectionSharing | null; pinned_at?: string | null }; total: number }) {
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [alsoDeletePosts, setAlsoDeletePosts] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const { openNewPost, space } = useLibrary();

  function onDelete() {
    startTransition(async () => {
      const res = await deleteCollection(collection.id, alsoDeletePosts);
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      setDeleteOpen(false);
      router.push("/collections");
    });
  }

  return (
    <div className="mb-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-xl shadow-sm">{collection.icon || <ColorDot color={collection.color} className="h-3 w-3" />}</span>
          <div className="min-w-0">
            <h1 className="truncate text-[22px] font-semibold tracking-tight">{collection.name}</h1>
            <p className="mt-0.5 text-sm text-muted">{collection.description || pluralize(total, "post")}</p>
            {collection.sharing && space.canEdit && (
              <button type="button" onClick={() => setShareOpen(true)} className="mt-2 rounded-md hover:opacity-80" title="Change sharing">
                <SharingBadge sharing={collection.sharing} />
                <span className="sr-only"> (change sharing)</span>
              </button>
            )}
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          {/* Anyone who can see the collection can pin it for themselves. */}
          <PinButton collectionId={collection.id} name={collection.name} pinned={Boolean(collection.pinned_at)} withLabel />
          {space.canEdit && (
          <>
          <Button variant="ghost" size="icon" onClick={() => setEditOpen(true)} aria-label="Edit collection" title="Edit collection">
            <Pencil className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" onClick={() => setDeleteOpen(true)} aria-label="Delete collection" title="Delete collection">
            <Trash2 className="h-4 w-4" />
          </Button>
          {/* Workspace collections are shared through workspace membership. */}
          {collection.workspace_id === null && (
            <Button variant="outline" onClick={() => setShareOpen(true)}>
              <Share2 className="h-4 w-4" aria-hidden /> Share
            </Button>
          )}
          <Button onClick={() => openNewPost({ collectionId: collection.id })}>
            <Plus className="h-4 w-4" aria-hidden /> Add post
          </Button>
          </>
          )}
        </div>
      </div>
      <CollectionFormDialog open={editOpen} onClose={() => setEditOpen(false)} collection={collection} />
      <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} collectionId={collection.id} collectionName={collection.name} />
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={onDelete}
        loading={pending}
        title={`Delete “${collection.name}”?`}
        description={alsoDeletePosts ? "The collection and every post in it will be permanently deleted." : "The collection will be deleted. Its posts move to Unsorted."}
        confirmLabel={alsoDeletePosts ? "Delete collection and posts" : "Delete collection"}
      >
        <label className="mt-4 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={alsoDeletePosts} onChange={(e) => setAlsoDeletePosts(e.target.checked)} className="h-4 w-4 accent-[var(--danger)]" />
          Also delete the posts in this collection
        </label>
      </ConfirmDialog>
    </div>
  );
}
