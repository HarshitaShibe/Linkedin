"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Check, Hash, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { TagWithCount } from "@/server/queries";
import { createTag, deleteTag, updateTag } from "@/server/actions/tags";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState, TagChip } from "@/components/ui/misc";
import { COLORS, type ColorName } from "@/lib/validation";
import { COLOR_DOT, asColor } from "@/lib/colors";
import { cn, pluralize } from "@/lib/utils";

export function TagsManager({ tags }: { tags: TagWithCount[] }) {
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    startTransition(async () => {
      const res = await createTag({ name });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message ?? "Tag ready");
      setName("");
    });
  }

  return (
    <div className="max-w-2xl">
      <form onSubmit={add} className="mb-6 flex gap-2">
        <div className="relative flex-1">
          <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-faint" aria-hidden />
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="New tag name" aria-label="New tag name" className="pl-9" />
        </div>
        <Button type="submit" loading={pending} disabled={!name.trim()}>
          <Plus className="h-4 w-4" aria-hidden /> Add tag
        </Button>
      </form>
      {tags.length === 0 ? (
        <EmptyState icon={<Hash className="h-5 w-5" />} title="No tags yet" description="Tags cut across collections — e.g. #leadership, #ai, #to-read. Add one above or while saving a post." />
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
          {tags.map((t) => (
            <TagRow key={t.id} tag={t} />
          ))}
        </ul>
      )}
    </div>
  );
}

function TagRow({ tag }: { tag: TagWithCount }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(tag.name);
  const [color, setColor] = useState<ColorName>(asColor(tag.color));
  const [confirm, setConfirm] = useState(false);
  const [pending, startTransition] = useTransition();

  function save(e?: React.FormEvent) {
    e?.preventDefault();
    startTransition(async () => {
      const res = await updateTag(tag.id, { name, color });
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
      setEditing(false);
    });
  }

  function remove() {
    startTransition(async () => {
      const res = await deleteTag(tag.id);
      setConfirm(false);
      if (!res.ok) return void toast.error(res.error);
      toast.success(res.message);
    });
  }

  if (editing)
    return (
      <li className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
        <form onSubmit={save} className="flex flex-1 items-center gap-2">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="Tag name" className="h-8" />
        </form>
        <div className="flex items-center gap-1" role="radiogroup" aria-label="Tag color">
          {COLORS.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={c} onClick={() => setColor(c)} className={cn("flex h-6 w-6 items-center justify-center rounded-full", color === c && "bg-surface-3")}>
              <span className={cn("h-3 w-3 rounded-full", COLOR_DOT[c])} />
            </button>
          ))}
        </div>
        <div className="flex gap-1">
          <Button size="icon-sm" variant="ghost" onClick={() => setEditing(false)} aria-label="Cancel">
            <X className="h-4 w-4" />
          </Button>
          <Button size="icon-sm" onClick={() => save()} loading={pending} aria-label="Save tag">
            {!pending && <Check className="h-4 w-4" />}
          </Button>
        </div>
      </li>
    );

  return (
    <li className="group flex items-center gap-3 px-3 py-2.5">
      <Link href={`/posts?tag=${tag.id}`} className="flex min-w-0 flex-1 items-center gap-3">
        <TagChip name={tag.name} color={tag.color} className="h-6 px-2 text-xs" />
        <span className="text-xs text-faint">{pluralize(tag.post_count, "post")}</span>
      </Link>
      <div className="flex gap-0.5 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
        <Button size="icon-sm" variant="ghost" onClick={() => setEditing(true)} aria-label={`Edit tag ${tag.name}`}>
          <Pencil className="h-3.5 w-3.5" />
        </Button>
        <Button size="icon-sm" variant="ghost" onClick={() => setConfirm(true)} aria-label={`Delete tag ${tag.name}`}>
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={remove}
        loading={pending}
        title={`Delete #${tag.name}?`}
        description={`The tag will be removed from ${pluralize(tag.post_count, "post")}. The posts themselves are kept.`}
        confirmLabel="Delete tag"
      />
    </li>
  );
}
