"use client";

import { useId, useMemo, useRef, useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";
import { createTag } from "@/server/actions/tags";
import type { Tag } from "@/server/queries";
import { TagChip } from "@/components/ui/misc";
import { cn } from "@/lib/utils";

const MAX_TAGS = 20;

/** Multi-select combobox: pick existing tags or press Enter to create one. */
export function TagPicker({
  allTags,
  value,
  onChange,
  onTagCreated,
}: {
  allTags: Tag[];
  value: string[];
  onChange: (ids: string[]) => void;
  onTagCreated: (tag: Tag) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const byId = useMemo(() => new Map(allTags.map((t) => [t.id, t])), [allTags]);
  const selected = value.map((id) => byId.get(id)).filter((t): t is Tag => Boolean(t));
  const q = query.trim().replace(/^#+/, "").toLowerCase();
  const options = allTags.filter((t) => !value.includes(t.id) && (!q || t.name.toLowerCase().includes(q))).slice(0, 8);
  const exact = allTags.some((t) => t.name.toLowerCase() === q);
  const canCreate = q.length > 0 && q.length <= 40 && !exact;
  const total = options.length + (canCreate ? 1 : 0);

  function add(id: string) {
    if (value.length >= MAX_TAGS) {
      toast.error(`A post can have at most ${MAX_TAGS} tags.`);
      return;
    }
    if (!value.includes(id)) onChange([...value, id]);
    setQuery("");
    setActive(0);
    inputRef.current?.focus();
  }

  function create() {
    const name = query.trim().replace(/^#+/, "");
    if (!name) return;
    startTransition(async () => {
      const res = await createTag({ name });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      onTagCreated(res.data);
      add(res.data.id);
    });
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((a) => Math.min(a + 1, Math.max(total - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter" || e.key === ",") {
      if (!q) return;
      e.preventDefault();
      if (active < options.length) add(options[active].id);
      else if (canCreate) create();
    } else if (e.key === "Backspace" && !query && value.length) {
      onChange(value.slice(0, -1));
    } else if (e.key === "Escape" && open) {
      e.stopPropagation();
      setOpen(false);
    }
  }

  return (
    <div className="relative">
      <div
        className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-2 py-1.5 shadow-sm focus-within:border-accent focus-within:ring-3 focus-within:ring-[var(--ring)]"
        onClick={() => inputRef.current?.focus()}
      >
        {selected.map((t) => (
          <TagChip key={t.id} name={t.name} color={t.color}>
            <button
              type="button"
              aria-label={`Remove tag ${t.name}`}
              className="-mr-0.5 rounded opacity-60 hover:opacity-100"
              onClick={(e) => {
                e.stopPropagation();
                onChange(value.filter((id) => id !== t.id));
              }}
            >
              <X className="h-3 w-3" />
            </button>
          </TagChip>
        ))}
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onKeyDown={onKeyDown}
          placeholder={selected.length ? "" : "Add tags…"}
          role="combobox"
          aria-expanded={open && total > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-label="Add tags"
          maxLength={40}
          className="h-6 min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-faint"
        />
      </div>
      {open && total > 0 && (
        <ul id={listId} role="listbox" className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-xl border border-border bg-surface p-1 shadow-md animate-fade-in">
          {options.map((t, i) => (
            <li
              key={t.id}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                add(t.id);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn("flex cursor-pointer items-center rounded-lg px-2 py-1.5 text-sm", i === active && "bg-surface-2")}
            >
              <TagChip name={t.name} color={t.color} />
            </li>
          ))}
          {canCreate && (
            <li
              role="option"
              aria-selected={active === options.length}
              onMouseDown={(e) => {
                e.preventDefault();
                create();
              }}
              onMouseEnter={() => setActive(options.length)}
              className={cn("flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-muted", active === options.length && "bg-surface-2 text-fg")}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              {pending ? "Creating…" : <>Create tag “{query.trim().replace(/^#+/, "")}”</>}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
