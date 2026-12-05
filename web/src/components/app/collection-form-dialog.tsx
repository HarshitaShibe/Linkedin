"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label, Textarea } from "@/components/ui/input";
import { createCollection, updateCollection } from "@/lib/actions/collections";
import { COLORS, type ColorName } from "@/lib/validation";
import { COLOR_DOT, asColor } from "@/lib/colors";
import { cn } from "@/lib/utils";

const ICONS = ["", "📚", "💡", "🚀", "🧠", "💼", "📈", "🎯", "🛠️", "✍️", "🎨", "🔖"];

export interface EditableCollection {
  id: string;
  name: string;
  description: string | null;
  color: string;
  icon: string | null;
}

export function CollectionFormDialog({ open, onClose, collection }: { open: boolean; onClose: () => void; collection?: EditableCollection }) {
  return (
    <Dialog open={open} onClose={onClose} title={collection ? "Edit collection" : "New collection"} description={collection ? undefined : "Group related posts — e.g. “Hiring”, “Growth ideas”, “Learning Rust”."}>
      {open && <CollectionForm key={collection?.id ?? "new"} collection={collection} onDone={onClose} />}
    </Dialog>
  );
}

function CollectionForm({ collection, onDone }: { collection?: EditableCollection; onDone: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(collection?.name ?? "");
  const [description, setDescription] = useState(collection?.description ?? "");
  const [color, setColor] = useState<ColorName>(asColor(collection?.color ?? "indigo"));
  const [icon, setIcon] = useState(collection?.icon ?? "");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setErrors({ name: "Name is required." });
      return;
    }
    startTransition(async () => {
      const input = { name, description, color, icon };
      const res = collection ? await updateCollection(collection.id, input) : await createCollection(input);
      if (!res.ok) {
        setErrors(res.fieldErrors ?? {});
        toast.error(res.error);
        return;
      }
      toast.success(res.message ?? "Saved");
      onDone();
      if (!collection) router.push(`/collections/${res.data.id}`);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <Label htmlFor="collection-name">Name</Label>
        <Input id="collection-name" data-autofocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} aria-invalid={Boolean(errors.name)} placeholder="e.g. Product strategy" />
        <FieldError>{errors.name}</FieldError>
      </div>
      <div>
        <Label htmlFor="collection-description">Description <span className="font-normal text-faint">(optional)</span></Label>
        <Textarea id="collection-description" rows={2} value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} />
        <FieldError>{errors.description}</FieldError>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium">Color</legend>
        <div className="flex flex-wrap gap-2" role="radiogroup">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={color === c}
              aria-label={c}
              onClick={() => setColor(c)}
              className={cn("flex h-7 w-7 items-center justify-center rounded-full border border-transparent", color === c && "border-border-strong bg-surface-2")}
            >
              <span className={cn("h-3.5 w-3.5 rounded-full", COLOR_DOT[c])} />
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium">Icon <span className="font-normal text-faint">(optional)</span></legend>
        <div className="flex flex-wrap gap-1.5" role="radiogroup">
          {ICONS.map((i) => (
            <button
              key={i || "none"}
              type="button"
              role="radio"
              aria-checked={icon === i}
              aria-label={i || "No icon"}
              onClick={() => setIcon(i)}
              className={cn("flex h-8 w-8 items-center justify-center rounded-lg border border-border text-base hover:bg-surface-2", icon === i && "border-accent bg-accent-soft")}
            >
              {i || <span className="text-xs text-faint">—</span>}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="flex justify-end gap-2 border-t border-border pt-4">
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={pending}>
          {collection ? "Save changes" : "Create collection"}
        </Button>
      </div>
    </form>
  );
}
