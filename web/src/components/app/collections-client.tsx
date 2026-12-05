"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FolderPlus, Folder, Pencil, Plus, Share2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { CollectionWithCount } from "@/server/queries";
import type { Tables } from "@/lib/types/database";
import { deleteCollection } from "@/server/actions/collections";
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
        <Link key={c.id} href={`/collections/${c.id}`} className="group relative overflow-hidden rounded-xl border border-border bg-surface p-4 shadow-sm transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-md">
          <span aria-hidden className={cn("absolute inset-x-0 top-0 h-0.5 opacity-70", COLOR_DOT[asColor(c.color)])} />
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-2 text-lg">{c.icon || <ColorDot color={c.color} className="h-3 w-3" />}</span>
            <div className="min-w-0">
              <h2 className="truncate text-[15px] font-medium tracking-tight">{c.name}</h2>
              <p className="text-xs text-faint">{pluralize(c.post_count, "post")}</p>
            </div>
          </div>
          {c.description && <p className="mt-3 line-clamp-2 text-[13px] text-muted">{c.description}</p>}
          <p className="mt-3 text-xs text-faint">{c.last_accessed_at ? `Opened ${timeAgo(c.last_accessed_at)}` : `Created ${timeAgo(c.created_at)}`}</p>
        </Link>
      ))}
    </div>
  );
}

export function CollectionHeader({ collection, total }: { collection: Tables<"collections">; total: number }) {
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
          </div>
        </div>
        {space.canEdit && (
        <div className="flex shrink-0 gap-2">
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
        </div>
        )}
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
