"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArchiveRestore, Star, StarOff, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { PostWithRelations } from "@/server/queries";
import { bulkUpdatePosts, undoBulkUpdate, type BulkOp } from "@/lib/actions/bulk";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { pluralize } from "@/lib/utils";
import { useLibrary } from "./library-context";

/** Actions for the selected posts, pinned to the bottom of the screen. */
export function BulkBar({ selected, onDone, onExit }: { selected: PostWithRelations[]; onDone: () => void; onExit: () => void }) {
  const { collections, tags } = useLibrary();
  const [pending, startTransition] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const router = useRouter();
  const n = selected.length;
  const allFavorite = n > 0 && selected.every((p) => p.is_favorite);
  const allArchived = n > 0 && selected.every((p) => p.is_archived);

  function run(op: BulkOp) {
    const ids = selected.map((p) => p.id);
    startTransition(async () => {
      const res = await bulkUpdatePosts(ids, op);
      if (!res.ok) return void toast.error(res.error);
      setConfirmDelete(false);
      onDone();
      const undo = res.data.undo;
      toast.success(res.message, undo
        ? {
            action: {
              label: "Undo",
              onClick: async () => {
                const back = await undoBulkUpdate(undo);
                if (!back.ok) return void toast.error(back.error);
                toast.success("Undone");
                router.refresh();
              },
            },
          }
        : undefined);
      router.refresh();
    });
  }

  return (
    <>
      <div
        role="toolbar"
        aria-label="Actions for selected posts"
        className="fixed inset-x-3 bottom-4 z-40 mx-auto flex max-w-3xl flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface/95 p-2.5 shadow-lg backdrop-blur sm:inset-x-6"
      >
        <span className="px-1.5 text-[13px] font-medium tabular-nums" aria-live="polite">
          {n ? `${pluralize(n, "item")} selected` : "Select items"}
        </span>
        <div className="flex flex-1 flex-wrap items-center justify-end gap-1.5">
          <Select
            aria-label="Move selected posts to collection"
            className="h-8 w-auto text-[13px]"
            value=""
            disabled={!n || pending}
            onChange={(e) => e.target.value && run({ kind: "move", collectionId: e.target.value === "__none" ? null : e.target.value })}
          >
            <option value="">Move to…</option>
            <option value="__none">Unsorted</option>
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          {tags.length > 0 && (
            <Select
              aria-label="Add a tag to selected posts"
              className="h-8 w-auto text-[13px]"
              value=""
              disabled={!n || pending}
              onChange={(e) => e.target.value && run({ kind: "tag", tagId: e.target.value })}
            >
              <option value="">Add tag…</option>
              {tags.map((t) => (
                <option key={t.id} value={t.id}>
                  #{t.name}
                </option>
              ))}
            </Select>
          )}
          <Button size="sm" variant="outline" disabled={!n || pending} onClick={() => run({ kind: "favorite", value: !allFavorite })}>
            {allFavorite ? <StarOff className="h-3.5 w-3.5" aria-hidden /> : <Star className="h-3.5 w-3.5" aria-hidden />}
            {allFavorite ? "Unfavorite" : "Favorite"}
          </Button>
          <Button size="sm" variant="outline" disabled={!n || pending} onClick={() => run({ kind: "archive", value: !allArchived })}>
            {allArchived ? <ArchiveRestore className="h-3.5 w-3.5" aria-hidden /> : <Archive className="h-3.5 w-3.5" aria-hidden />}
            {allArchived ? "Restore" : "Archive"}
          </Button>
          <Button size="sm" variant="outline" disabled={!n || pending} onClick={() => setConfirmDelete(true)} className="text-[var(--danger)]">
            <Trash2 className="h-3.5 w-3.5" aria-hidden /> Delete
          </Button>
          <Button size="sm" variant="ghost" onClick={onExit} aria-label="Stop selecting">
            <X className="h-4 w-4" aria-hidden /> Done
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => run({ kind: "delete" })}
        loading={pending}
        title={`Delete ${pluralize(n, "item")}?`}
        description="They're removed from your library with their notes and tags. This can't be undone. To keep them out of the way instead, archive them."
        confirmLabel={`Delete ${pluralize(n, "item")}`}
      />
    </>
  );
}
