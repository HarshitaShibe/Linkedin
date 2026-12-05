"use client";

import { useState, useTransition, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { MessageSquare, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { DiscussionComment } from "@/server/discussion";
import { addComment, deleteComment, editComment } from "@/lib/actions/discussion";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { timeAgo } from "@/lib/utils";

const MAX = 4000;

/** A workspace post's discussion: every member reads it, editors write, authors edit, authors and admins delete. */
export function Discussion({
  postId,
  workspaceName,
  initial,
  canComment,
  canModerate,
}: {
  postId: string;
  workspaceName: string;
  initial: DiscussionComment[];
  canComment: boolean;
  canModerate: boolean;
}) {
  const [comments, setComments] = useState(initial);
  const [draft, setDraft] = useState("");
  const [pending, startTransition] = useTransition();
  const [confirmDelete, setConfirmDelete] = useState<DiscussionComment | null>(null);
  const router = useRouter();

  function post() {
    const text = draft.trim();
    if (!text) return;
    startTransition(async () => {
      const res = await addComment(postId, text);
      if (!res.ok) return void toast.error(res.error); // the draft stays, so nothing is lost
      setComments((cs) => [
        ...cs,
        { id: res.data.id, body: res.data.body, authorId: res.data.author_id, author: "You", createdAt: res.data.created_at, editedAt: null, mine: true },
      ]);
      setDraft("");
      router.refresh();
    });
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      post();
    }
  }

  function remove(c: DiscussionComment) {
    startTransition(async () => {
      const res = await deleteComment(c.id);
      if (!res.ok) return void toast.error(res.error);
      setComments((cs) => cs.filter((x) => x.id !== c.id));
      setConfirmDelete(null);
      toast.success("Comment deleted");
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="discussion-heading">
      <h2 id="discussion-heading" className="mb-1 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-faint">
        <MessageSquare className="h-3.5 w-3.5" aria-hidden /> Discussion{comments.length ? ` · ${comments.length}` : ""}
      </h2>
      <p className="mb-3 text-xs text-faint">Visible to everyone in {workspaceName}.</p>

      {comments.length === 0 ? (
        <p className="mb-3 text-sm text-muted">No comments yet.{canComment ? " Start the discussion: what should the team take from this?" : ""}</p>
      ) : (
        <ol className="mb-4 space-y-3" aria-label="Comments">
          {comments.map((c) => (
            <CommentItem
              key={c.id}
              comment={c}
              canDelete={c.mine || canModerate}
              onSaved={(next) => setComments((cs) => cs.map((x) => (x.id === next.id ? next : x)))}
              onDelete={() => setConfirmDelete(c)}
            />
          ))}
        </ol>
      )}

      {canComment ? (
        <div>
          <label htmlFor="new-comment" className="sr-only">
            Add a comment
          </label>
          <Textarea
            id="new-comment"
            value={draft}
            maxLength={MAX}
            rows={3}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={onKey}
            placeholder="Add a comment for the team…"
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="text-xs text-faint">Ctrl+Enter to post</span>
            <Button size="sm" onClick={post} loading={pending} disabled={!draft.trim()}>
              Post comment
            </Button>
          </div>
        </div>
      ) : (
        <p className="rounded-lg bg-surface-2/60 px-3 py-2 text-xs text-muted">You have view-only access: you can read the discussion; editors and admins can comment.</p>
      )}

      <ConfirmDialog
        open={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => confirmDelete && remove(confirmDelete)}
        loading={pending}
        title="Delete this comment?"
        description={confirmDelete?.mine ? "It's removed for everyone in the workspace. This can't be undone." : `You're deleting ${confirmDelete?.author}'s comment as an admin. It's removed for everyone and can't be undone.`}
        confirmLabel="Delete comment"
      />
    </section>
  );
}

function CommentItem({
  comment: c,
  canDelete,
  onSaved,
  onDelete,
}: {
  comment: DiscussionComment;
  canDelete: boolean;
  onSaved: (c: DiscussionComment) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(c.body);
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const res = await editComment(c.id, text);
      if (!res.ok) return void toast.error(res.error);
      onSaved({ ...c, body: res.data.body, editedAt: res.data.edited_at });
      setEditing(false);
    });
  }

  return (
    <li className="rounded-xl border border-border bg-surface p-3.5 shadow-sm" aria-label={`Comment by ${c.author}`}>
      <div className="mb-1 flex items-center gap-2 text-xs text-faint">
        <span className="font-medium text-fg">{c.author}</span>
        <span aria-hidden>·</span>
        <time dateTime={c.createdAt} title={new Date(c.createdAt).toLocaleString()} suppressHydrationWarning>
          {timeAgo(c.createdAt)}
        </time>
        {c.editedAt && <span title={`Edited ${new Date(c.editedAt).toLocaleString()}`}>· edited</span>}
        <span className="ml-auto flex gap-0.5">
          {c.mine && !editing && (
            <button type="button" onClick={() => setEditing(true)} className="rounded p-1 hover:bg-surface-2 hover:text-fg" aria-label="Edit comment">
              <Pencil className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
          {canDelete && !editing && (
            <button type="button" onClick={onDelete} className="rounded p-1 hover:bg-surface-2 hover:text-[var(--danger)]" aria-label="Delete comment">
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
            </button>
          )}
        </span>
      </div>
      {editing ? (
        <div>
          <Textarea aria-label="Edit comment text" value={text} maxLength={MAX} rows={3} onChange={(e) => setText(e.target.value)} autoFocus />
          <div className="mt-2 flex justify-end gap-2">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setText(c.body);
                setEditing(false);
              }}
            >
              Cancel
            </Button>
            <Button size="sm" onClick={save} loading={pending} disabled={!text.trim() || text.trim() === c.body}>
              Save
            </Button>
          </div>
        </div>
      ) : (
        <p className="whitespace-pre-wrap text-[14px] leading-relaxed">{c.body}</p>
      )}
    </li>
  );
}
