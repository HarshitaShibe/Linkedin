"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { logger } from "@/lib/logger";
import { getSessionUser } from "@/server/auth";
import { consumeRateLimit } from "@/server/rate-limit";

const idSchema = z.uuid();
const SIGNED_OUT = "You're signed out. Sign in again.";
const PRIVATE_MAX = 10_000;
const COMMENT_MAX = 4_000;
/** The column is required by the type, but a trigger always sets it from the post. */
const SET_BY_DATABASE = "00000000-0000-0000-0000-000000000000";

async function ctx(limit: "post.write" | "comment.write") {
  const user = await getSessionUser();
  if (!user) return { error: fail(SIGNED_OUT, { code: "unauthorized" }) } as const;
  const supabase = await createClient();
  if (!(await consumeRateLimit(supabase, limit))) {
    return { error: fail("Too many changes at once. Wait a minute and try again.", { code: "rate_limited" }) } as const;
  }
  return { user, supabase } as const;
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Update, or insert if there's nothing to update. (An upsert would need UPDATE
 * rights on user_id and post_id, which the table deliberately doesn't grant.)
 */
async function writePrivateNote(supabase: Supabase, userId: string, postId: string, body: string) {
  const update = () => supabase.from("post_private_notes").update({ body }).eq("post_id", postId).eq("user_id", userId).select("post_id");
  const first = await update();
  if (first.error || first.data.length) return first;
  const inserted = await supabase.from("post_private_notes").insert({ post_id: postId, body });
  // A parallel save inserted it first: update that row instead.
  return inserted.error?.code === "23505" ? update() : inserted;
}

/**
 * Your private notes on a workspace post (autosaved). Only you can read them;
 * RLS enforces it. Empty text removes them.
 */
export async function setPrivateNotes(postId: string, body: string): Promise<ActionResult<null>> {
  if (!idSchema.safeParse(postId).success || typeof body !== "string") return fail("Invalid post.", { code: "validation" });
  if (body.length > PRIVATE_MAX) return fail(`Notes can be up to ${PRIVATE_MAX.toLocaleString("en")} characters.`, { code: "validation" });
  const c = await ctx("post.write");
  if ("error" in c) return c.error!;
  const { supabase, user } = c;
  const { error } = body.trim() ? await writePrivateNote(supabase, user.id, postId, body) : await supabase.from("post_private_notes").delete().eq("post_id", postId).eq("user_id", user.id);
  if (error) {
    if (error.code === "42501") return fail("You can't add private notes to this post.", { code: "unauthorized" });
    logger.error("private_notes.save_failed", error, { userId: user.id });
    return fail("Could not save your notes.", { code: "server" });
  }
  return ok(null, "Notes saved");
}

export interface CommentRow {
  id: string;
  body: string;
  author_id: string | null;
  created_at: string;
  edited_at: string | null;
}

const bodySchema = z.string().trim().min(1, "Write something first.").max(COMMENT_MAX, `Comments can be up to ${COMMENT_MAX.toLocaleString("en")} characters.`);

/** Add to a workspace post's discussion (editors and above; RLS decides). */
export async function addComment(postId: string, body: string): Promise<ActionResult<CommentRow>> {
  if (!idSchema.safeParse(postId).success) return fail("Invalid post.", { code: "validation" });
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0].message, { code: "validation" });
  const c = await ctx("comment.write");
  if ("error" in c) return c.error!;
  const { supabase, user } = c;
  // workspace_id and author_id are set by the database from the post and the session.
  const { data, error } = await supabase
    .from("post_comments")
    .insert({ post_id: postId, body: parsed.data, workspace_id: SET_BY_DATABASE })
    .select("id,body,author_id,created_at,edited_at")
    .single();
  if (error) {
    if (error.code === "42501") return fail("Only editors can join the discussion in this workspace.", { code: "unauthorized" });
    if (error.code === "23514") return fail("Discussion is available on workspace posts.", { code: "validation" });
    logger.error("comments.add_failed", error, { userId: user.id });
    return fail("Could not post your comment.", { code: "server" });
  }
  revalidatePath(`/posts/${postId}`);
  return ok(data, "Comment posted");
}

export async function editComment(id: string, body: string): Promise<ActionResult<CommentRow>> {
  if (!idSchema.safeParse(id).success) return fail("Invalid comment.", { code: "validation" });
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0].message, { code: "validation" });
  const c = await ctx("comment.write");
  if ("error" in c) return c.error!;
  const { supabase, user } = c;
  const { data, error } = await supabase
    .from("post_comments")
    .update({ body: parsed.data })
    .eq("id", id)
    .select("id,body,author_id,created_at,edited_at,post_id")
    .maybeSingle();
  if (error) {
    logger.error("comments.edit_failed", error, { userId: user.id });
    return fail("Could not edit the comment.", { code: "server" });
  }
  if (!data) return fail("You can only edit your own comments.", { code: "unauthorized" });
  revalidatePath(`/posts/${data.post_id}`);
  const { post_id: _postId, ...row } = data;
  void _postId;
  return ok(row, "Comment updated");
}

export async function deleteComment(id: string): Promise<ActionResult<{ id: string }>> {
  if (!idSchema.safeParse(id).success) return fail("Invalid comment.", { code: "validation" });
  const c = await ctx("comment.write");
  if ("error" in c) return c.error!;
  const { supabase, user } = c;
  const { data, error } = await supabase.from("post_comments").delete().eq("id", id).select("id,post_id").maybeSingle();
  if (error) {
    logger.error("comments.delete_failed", error, { userId: user.id });
    return fail("Could not delete the comment.", { code: "server" });
  }
  if (!data) return fail("You can delete your own comments; admins can delete any.", { code: "unauthorized" });
  revalidatePath(`/posts/${data.post_id}`);
  return ok({ id }, "Comment deleted");
}
