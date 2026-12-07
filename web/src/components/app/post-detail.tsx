"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ArrowLeft, Copy, ExternalLink, Pencil, Star } from "lucide-react";
import type { PostWithRelations } from "@/server/queries";
import { PostMenu, usePostActions } from "./post-card";
import { useLibrary } from "./library-context";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import { movePost } from "@/lib/actions/posts";
import { toast } from "sonner";
import { NotesEditor } from "./notes-editor";
import { Discussion } from "./discussion";
import { setPrivateNotes } from "@/lib/actions/discussion";
import type { Discussion as DiscussionData } from "@/server/discussion";
import { ColorDot, TagChip } from "@/components/ui/misc";
import { cn, formatDate, timeAgo } from "@/lib/utils";
import { linkInfo } from "@/lib/save-url";
import { isSource, sourceOfUrl } from "@/lib/source";
import { SourceBadge } from "./source-badge";
import { ResourcePreviewPanel } from "./resource-preview";
import { parseStoredPreview } from "@/lib/link-preview";

export function PostDetail({ post, canEdit = true, discussion = null }: { post: PostWithRelations; canEdit?: boolean; discussion?: DiscussionData | null }) {
  const actions = usePostActions(post);
  const link = linkInfo(post.url);
  const source = isSource(post.source) ? post.source : sourceOfUrl(post.url);
  const { openEditPost } = useLibrary();
  const router = useRouter();

  return (
    <article className="mx-auto max-w-3xl">
      <button onClick={() => router.back()} className="mb-6 inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-fg">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Back
      </button>

      <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px] text-muted">
        <SourceBadge source={source} host={link.host} />
        <span aria-hidden className="text-faint">·</span>
        {post.collection ? (
          <Link href={`/collections/${post.collection.id}`} className="inline-flex items-center gap-1.5 hover:text-fg">
            {post.collection.icon ? <span>{post.collection.icon}</span> : <ColorDot color={post.collection.color} />}
            {post.collection.name}
          </Link>
        ) : (
          <Link href="/posts?collection=none" className="hover:text-fg">Unsorted</Link>
        )}
        {post.is_archived && (
          <span className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-1.5 py-0.5 text-xs">
            <Archive className="h-3 w-3" aria-hidden /> Archived
          </span>
        )}
      </div>

      <div className="flex items-start gap-3">
        <h1 className="flex-1 text-2xl font-semibold leading-tight tracking-tight sm:text-[28px]">{post.title}</h1>
        {canEdit && (
        <button
          onClick={actions.toggleFavorite}
          aria-pressed={actions.isFavorite}
          aria-label={actions.isFavorite ? "Remove from favorites" : "Add to favorites"}
          className={cn("mt-1 rounded-lg p-2 text-faint hover:bg-surface-2 hover:text-amber-500", actions.isFavorite && "text-amber-500")}
        >
          <Star className={cn("h-5 w-5", actions.isFavorite && "fill-current")} />
        </button>
        )}
      </div>
      {post.author_name && <p className="mt-1.5 text-sm text-muted">by {post.author_name}</p>}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button onClick={actions.open}>
          <ExternalLink className="h-4 w-4" aria-hidden /> {link.isLinkedIn ? "Open on LinkedIn" : `Open on ${link.host}`}
        </Button>
        <Button variant="outline" onClick={actions.copy}>
          <Copy className="h-4 w-4" aria-hidden /> Copy link
        </Button>
        {canEdit && (
          <>
            <Button variant="outline" onClick={() => openEditPost(post)}>
              <Pencil className="h-4 w-4" aria-hidden /> Edit
            </Button>
            <CollectionPicker post={post} />
            <PostMenu post={post} actions={actions} onEdit={() => openEditPost(post)} onDeleted={() => router.push("/posts")} align="left" />
          </>
        )}
      </div>

      {post.tags.length > 0 && (
        <div className="mt-6 flex flex-wrap gap-1.5">
          {post.tags.map((t) => (
            <Link key={t.id} href={`/posts?tag=${t.id}`}>
              <TagChip name={t.name} color={t.color} className="h-6 px-2 text-xs" />
            </Link>
          ))}
        </div>
      )}

      <div className="mt-8 space-y-8">
        <ResourcePreviewPanel
          postId={post.id}
          preview={link.isLinkedIn ? null : parseStoredPreview(post.preview)}
          fetchedAt={post.preview_fetched_at}
          host={link.host}
          userTitle={post.title}
          isLinkedIn={link.isLinkedIn}
          canEdit={canEdit}
        />
        {post.description && (
          <section>
            <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-faint">Why it&apos;s worth keeping</h2>
            <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{post.description}</p>
          </section>
        )}
        <section>
          {canEdit ? (
            <>
              <label htmlFor="detail-notes" className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-faint">
                {discussion ? "Team notes" : "Notes"}
                {discussion && <span className="font-normal normal-case tracking-normal"> · visible to everyone in {discussion.workspaceName}</span>}
              </label>
              <NotesEditor key={post.id} postId={post.id} initial={post.notes} />
            </>
          ) : (
            <>
              <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-faint">{discussion ? "Team notes" : "Notes"}</h2>
              {post.notes ? (
                <div className="whitespace-pre-wrap rounded-xl border border-border bg-surface p-4 text-[15px] leading-relaxed shadow-sm">{post.notes}</div>
              ) : (
                <p className="text-sm text-muted">No notes.</p>
              )}
            </>
          )}
        </section>
        {discussion && (
          <section>
            <label htmlFor="private-notes" className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-faint">
              My private notes <span className="font-normal normal-case tracking-normal">· only you can see these</span>
            </label>
            <NotesEditor
              key={`private-${post.id}`}
              id="private-notes"
              postId={post.id}
              initial={discussion.privateNotes}
              placeholder="Your own thoughts on this post, kept out of the team's view…"
              save={(text) => setPrivateNotes(post.id, text)}
            />
          </section>
        )}
        {discussion && (
          <Discussion
            key={`discussion-${post.id}`}
            postId={post.id}
            workspaceName={discussion.workspaceName}
            initial={discussion.comments}
            canComment={discussion.canComment}
            canModerate={discussion.canModerate}
          />
        )}
        <section className="rounded-xl border border-border bg-surface-2/50 p-4 text-[13px]">
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[max-content_1fr]">
            <dt className="text-faint">Link</dt>
            <dd className="truncate font-mono text-xs leading-5">
              <a href={post.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{post.url}</a>
            </dd>
            {post.original_url && (
              <>
                <dt className="text-faint">Short link</dt>
                <dd className="truncate font-mono text-xs leading-5" title="The short link this was saved from">
                  {post.original_url}
                </dd>
              </>
            )}
            <dt className="text-faint">Saved</dt>
            <dd>{formatDate(post.created_at)}</dd>
            {post.updated_at !== post.created_at && (
              <>
                <dt className="text-faint">Last edited</dt>
                <dd>{timeAgo(post.updated_at)}</dd>
              </>
            )}
            {post.last_opened_at && (
              <>
                <dt className="text-faint">Last opened</dt>
                <dd>{timeAgo(post.last_opened_at)}</dd>
              </>
            )}
          </dl>
          <p className="mt-3 border-t border-border pt-3 text-xs leading-relaxed text-faint">
            {link.isLinkedIn ? "Postshelf keeps this link and everything you wrote about it, not a copy of the post. If the author deletes the post or LinkedIn limits access, the link may stop working, but your title, notes and tags stay here." : "Postshelf keeps this link and everything you wrote about it, not a copy of the page. If the page moves or is taken down, your title, notes and tags stay here."}
          </p>
        </section>
      </div>
    </article>
  );
}

/** Move the post between collections in place; the change applies at once and rolls back if it fails. */
function CollectionPicker({ post }: { post: PostWithRelations }) {
  const { collections } = useLibrary();
  const [value, setValue] = useState(post.collection_id ?? "");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function change(next: string) {
    const before = value;
    setValue(next);
    startTransition(async () => {
      const res = await movePost(post.id, next || null);
      if (!res.ok) {
        setValue(before);
        return void toast.error(res.error);
      }
      const name = collections.find((c) => c.id === next)?.name;
      toast.success(name ? `Moved to ${name}` : "Moved to Unsorted");
      router.refresh();
    });
  }

  return (
    <Select aria-label="Collection" value={value} disabled={pending} onChange={(e) => change(e.target.value)} className="w-auto max-w-52">
      <option value="">Unsorted</option>
      {collections.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </Select>
  );
}
