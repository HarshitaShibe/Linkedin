"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, CheckCheck, ExternalLink, Inbox, Sparkles } from "lucide-react";
import { toast } from "sonner";
import type { PostWithRelations } from "@/server/queries";
import type { InboxSuggestions } from "@/lib/inbox-suggest";
import { fileInboxPost, markInboxDone, restoreInboxPost } from "@/server/actions/inbox";
import { linkInfo } from "@/lib/save-url";
import { cn, timeAgo } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState, TagChip } from "@/components/ui/misc";
import { Select } from "@/components/ui/input";
import { useLibrary } from "./library-context";

type Item = { post: PostWithRelations; suggestions: InboxSuggestions };

export function InboxList({ items, total }: { items: Item[]; total: number }) {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [confirmAll, setConfirmAll] = useState(false);
  const [pending, startTransition] = useTransition();
  const { space } = useLibrary();
  const router = useRouter();
  const visible = items.filter((i) => !hidden.has(i.post.id));
  const remaining = total - hidden.size;

  const hide = (id: string) => setHidden((h) => new Set(h).add(id));
  const unhide = (id: string) =>
    setHidden((h) => {
      const next = new Set(h);
      next.delete(id);
      return next;
    });

  function allDone() {
    startTransition(async () => {
      const ids = visible.map((i) => i.post.id);
      const res = await markInboxDone(ids);
      if (!res.ok) return void toast.error(res.error);
      setHidden((h) => new Set([...h, ...ids]));
      setConfirmAll(false);
      toast.success(res.message);
      router.refresh();
    });
  }

  if (visible.length === 0) {
    return (
      <EmptyState
        icon={<Inbox className="h-5 w-5" />}
        title="Inbox zero"
        description={
          remaining > 0
            ? "Refresh to see more."
            : "New posts you save without picking a collection land here, with suggestions for where they belong."
        }
      />
    );
  }

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-sm text-muted" aria-live="polite">
          {remaining} {remaining === 1 ? "post" : "posts"} to organise{remaining > visible.length ? ` · showing the oldest ${visible.length}` : ""}
        </p>
        {space.canEdit && (
          <Button variant="outline" size="sm" onClick={() => setConfirmAll(true)}>
            <CheckCheck className="h-4 w-4" aria-hidden /> Mark all as done
          </Button>
        )}
      </div>
      <ul className="space-y-3" aria-label="Inbox">
        {visible.map((item) => (
          <InboxCard key={item.post.id} item={item} canEdit={space.canEdit} onFiled={hide} onRestored={unhide} />
        ))}
      </ul>
      <ConfirmDialog
        open={confirmAll}
        onClose={() => setConfirmAll(false)}
        onConfirm={allDone}
        loading={pending}
        danger={false}
        title="Mark all as done?"
        description={`The ${visible.length} posts shown leave the inbox and stay where they are in your library.`}
        confirmLabel="Mark all as done"
      />
    </>
  );
}

function InboxCard({ item, canEdit, onFiled, onRestored }: { item: Item; canEdit: boolean; onFiled: (id: string) => void; onRestored: (id: string) => void }) {
  const { post, suggestions } = item;
  const { collections, tags } = useLibrary();
  const [collectionId, setCollectionId] = useState<string>(suggestions.collections[0]?.id ?? "");
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const link = linkInfo(post.url);
  const titleId = `inbox-${post.id}-title`;
  const tagName = new Map(tags.map((t) => [t.id, t]));
  const changes = Boolean(collectionId) || tagIds.length > 0;

  function toggleTag(id: string) {
    setTagIds((ts) => (ts.includes(id) ? ts.filter((t) => t !== id) : [...ts, id]));
  }

  function file() {
    startTransition(async () => {
      const res = await fileInboxPost(post.id, collectionId || null, tagIds);
      if (!res.ok) return void toast.error(res.error);
      onFiled(post.id);
      const where = collections.find((c) => c.id === collectionId)?.name;
      toast.success(where ? `Filed in ${where}` : res.message, {
        action: {
          label: "Undo",
          onClick: async () => {
            const undo = await restoreInboxPost(res.data);
            if (!undo.ok) return void toast.error(undo.error);
            onRestored(post.id);
            router.refresh();
          },
        },
      });
      router.refresh();
    });
  }

  return (
    <li className="rounded-xl border border-border bg-surface p-4 shadow-sm" aria-labelledby={titleId}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={titleId} className="font-medium leading-snug">
            <Link href={`/posts/${post.id}`} className="hover:underline">
              {post.title}
            </Link>
          </h2>
          <p className="mt-0.5 text-[12px] text-faint">
            {link.isLinkedIn ? "LinkedIn" : link.host}
            {post.author_name ? ` · ${post.author_name}` : ""} · saved <span suppressHydrationWarning>{timeAgo(post.created_at)}</span>
          </p>
          {post.description && <p className="mt-1.5 line-clamp-2 text-sm text-muted">{post.description}</p>}
        </div>
        <a href={post.url} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded-md p-1.5 text-faint hover:bg-surface-2 hover:text-fg" aria-label={`Open “${post.title}”`}>
          <ExternalLink className="h-4 w-4" aria-hidden />
        </a>
      </div>

      {(suggestions.collections.length > 0 || suggestions.tags.length > 0) && (
        <div className="mt-3 space-y-2 rounded-lg bg-surface-2/60 p-3" aria-label="Suggestions">
          <p className="flex items-center gap-1.5 text-[12px] font-medium text-muted">
            <Sparkles className="h-3.5 w-3.5" aria-hidden /> Suggested from your library
          </p>
          {suggestions.collections.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Suggested collections">
              {suggestions.collections.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setCollectionId((c) => (c === s.id ? "" : s.id))}
                    aria-pressed={collectionId === s.id}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-left text-[13px] transition-colors",
                      collectionId === s.id ? "border-fg bg-surface" : "border-border bg-surface hover:border-border-strong",
                    )}
                  >
                    <span className="font-medium">{s.name}</span>
                    <span className="block text-[11px] text-faint">{s.reason}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {suggestions.tags.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Suggested tags">
              {suggestions.tags.map((s) => {
                const on = tagIds.includes(s.id);
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      disabled={!canEdit}
                      onClick={() => toggleTag(s.id)}
                      aria-pressed={on}
                      title={s.reason}
                      aria-label={`Tag ${s.name} (${s.reason})`}
                      className={cn("inline-flex items-center gap-1 rounded-md transition-opacity", !on && "opacity-60 hover:opacity-100")}
                    >
                      <TagChip name={s.name} color={tagName.get(s.id)?.color ?? "slate"}>
                        {on && <Check className="h-3 w-3" aria-hidden />}
                      </TagChip>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {canEdit && (
        <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
          <Select aria-label={`Collection for ${post.title}`} value={collectionId} onChange={(e) => setCollectionId(e.target.value)} className="sm:w-56">
            <option value="">No collection</option>
            {collections.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Button onClick={file} loading={pending} variant={changes ? "primary" : "outline"} aria-label={changes ? `File ${post.title}` : `Mark ${post.title} as done`}>
            {changes ? "File" : "Done"}
          </Button>
        </div>
      )}
    </li>
  );
}
