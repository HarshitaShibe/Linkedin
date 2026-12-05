import "server-only";
import { createClient } from "@/lib/supabase/server";
import { logger } from "@/lib/logger";
import { getSessionUser } from "@/server/auth";
import { getWorkspaceSpace } from "@/server/workspace";
import { DataError } from "@/server/queries";

export interface DiscussionComment {
  id: string;
  body: string;
  authorId: string | null;
  /** The author's email as workspace members already see it, or "Former member". */
  author: string;
  createdAt: string;
  editedAt: string | null;
  mine: boolean;
}

export interface Discussion {
  workspaceName: string;
  comments: DiscussionComment[];
  canComment: boolean;
  canModerate: boolean;
  privateNotes: string | null;
}

/** Private notes and discussion for a workspace post (null for personal posts). All reads go through RLS. */
export async function getDiscussion(post: { id: string; workspace_id: string | null }): Promise<Discussion | null> {
  if (!post.workspace_id) return null;
  const [user, space] = await Promise.all([getSessionUser(), getWorkspaceSpace(post.workspace_id)]);
  if (!user || !space || space.type !== "workspace") return null;
  const supabase = await createClient();
  const [comments, members, notes] = await Promise.all([
    supabase.from("post_comments").select("id,body,author_id,created_at,edited_at").eq("post_id", post.id).order("created_at", { ascending: true }).limit(500),
    supabase.from("workspace_members").select("user_id,email").eq("workspace_id", post.workspace_id),
    supabase.from("post_private_notes").select("body").eq("post_id", post.id).eq("user_id", user.id).maybeSingle(),
  ]);
  for (const r of [comments, members, notes]) {
    if (r.error) {
      logger.error("discussion.load_failed", r.error);
      throw new DataError("Could not load the discussion.", r.error);
    }
  }
  const emails = new Map((members.data ?? []).map((m) => [m.user_id, m.email]));
  return {
    workspaceName: space.name,
    canComment: space.canEdit,
    canModerate: space.canManage,
    privateNotes: notes.data?.body ?? null,
    comments: (comments.data ?? []).map((c) => ({
      id: c.id,
      body: c.body,
      authorId: c.author_id,
      author: c.author_id === user.id ? "You" : (c.author_id && emails.get(c.author_id)) || "Former member",
      createdAt: c.created_at,
      editedAt: c.edited_at,
      mine: c.author_id === user.id,
    })),
  };
}
