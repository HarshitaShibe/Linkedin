"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { logger } from "@/lib/logger";
import { getSessionUser } from "@/server/auth";
import { consumeRateLimit } from "@/server/rate-limit";
import { getCurrentSpace, VIEW_ONLY } from "@/server/workspace";

const idSchema = z.uuid();
const SIGNED_OUT = "You're signed out. Sign in again.";

/** What a post looked like before filing, so it can be undone. */
export interface InboxSnapshot {
  id: string;
  collectionId: string | null;
  tagIds: string[];
}

type Ready =
  | { ok: false; error: ActionResult<never> }
  | { ok: true; user: NonNullable<Awaited<ReturnType<typeof getSessionUser>>>; supabase: Awaited<ReturnType<typeof createClient>> };

async function ready(): Promise<Ready> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: fail(SIGNED_OUT, { code: "unauthorized" }) };
  const space = await getCurrentSpace();
  if (!space.canEdit) return { ok: false, error: fail(VIEW_ONLY, { code: "unauthorized" }) };
  const supabase = await createClient();
  if (!(await consumeRateLimit(supabase, "post.write"))) {
    return { ok: false, error: fail("Too many changes at once. Wait a minute and try again.", { code: "rate_limited" }) };
  }
  return { ok: true, user, supabase };
}

/**
 * File an inbox post: optionally put it in a collection and add tags (existing
 * tags are kept), then take it out of the inbox.
 */
export async function fileInboxPost(id: string, collectionId: string | null, addTagIds: string[]): Promise<ActionResult<InboxSnapshot>> {
  if (!idSchema.safeParse(id).success) return fail("Invalid post.", { code: "validation" });
  if (collectionId !== null && !idSchema.safeParse(collectionId).success) return fail("Invalid collection.", { code: "validation" });
  if (!Array.isArray(addTagIds) || addTagIds.length > 20 || !addTagIds.every((t) => idSchema.safeParse(t).success)) {
    return fail("Invalid tags.", { code: "validation" });
  }
  const ctx = await ready();
  if (!ctx.ok) return ctx.error;
  const { supabase, user } = ctx;

  const { data: before } = await supabase.from("saved_posts").select("collection_id, post_tags(tag_id)").eq("id", id).maybeSingle();
  if (!before) return fail("Post not found.", { code: "not_found" });
  const snapshot: InboxSnapshot = { id, collectionId: before.collection_id, tagIds: (before.post_tags ?? []).map((t) => t.tag_id) };

  const patch: { in_inbox: boolean; collection_id?: string } = { in_inbox: false };
  if (collectionId) patch.collection_id = collectionId;
  const { data, error } = await supabase.from("saved_posts").update(patch).eq("id", id).select("id").maybeSingle();
  if (error) {
    if (error.code === "23503") return fail("That collection no longer exists.", { code: "validation" });
    logger.error("inbox.file_failed", error, { userId: user.id });
    return fail("Could not file the post.", { code: "server" });
  }
  if (!data) return fail("Post not found.", { code: "not_found" });

  const newTags = addTagIds.filter((t) => !snapshot.tagIds.includes(t));
  if (newTags.length) {
    const { error: tagError } = await supabase.rpc("set_post_tags", { p_post_id: id, p_tag_ids: [...snapshot.tagIds, ...newTags] });
    if (tagError) {
      logger.error("inbox.tags_failed", tagError, { userId: user.id });
      revalidatePath("/", "layout");
      return ok(snapshot, "Filed, but the tags couldn't be added.");
    }
  }
  revalidatePath("/", "layout");
  return ok(snapshot, collectionId ? "Filed" : newTags.length ? "Tagged and done" : "Marked as done");
}

/** Undo filing: restore the collection and tags, and put the post back in the inbox. */
export async function restoreInboxPost(snapshot: InboxSnapshot): Promise<ActionResult<{ id: string }>> {
  if (!idSchema.safeParse(snapshot?.id).success) return fail("Invalid post.", { code: "validation" });
  if (snapshot.collectionId !== null && !idSchema.safeParse(snapshot.collectionId).success) return fail("Invalid collection.", { code: "validation" });
  if (!Array.isArray(snapshot.tagIds) || snapshot.tagIds.length > 50 || !snapshot.tagIds.every((t) => idSchema.safeParse(t).success)) {
    return fail("Invalid tags.", { code: "validation" });
  }
  const ctx = await ready();
  if (!ctx.ok) return ctx.error;
  const { supabase, user } = ctx;
  // Restore the collection first: putting a post into a collection takes it out of the inbox.
  const { data, error } = await supabase.from("saved_posts").update({ collection_id: snapshot.collectionId }).eq("id", snapshot.id).select("id").maybeSingle();
  if (!error && data) {
    const again = await supabase.from("saved_posts").update({ in_inbox: true }).eq("id", snapshot.id);
    if (again.error) logger.error("inbox.restore_failed", again.error, { userId: user.id });
    await supabase.rpc("set_post_tags", { p_post_id: snapshot.id, p_tag_ids: snapshot.tagIds });
  }
  if (error || !data) {
    if (error) logger.error("inbox.restore_failed", error, { userId: user.id });
    return fail("Could not undo.", { code: "server" });
  }
  revalidatePath("/", "layout");
  return ok({ id: snapshot.id }, "Back in the inbox");
}

/** Clear several posts from the inbox at once (they stay where they are). */
export async function markInboxDone(ids: string[]): Promise<ActionResult<{ count: number }>> {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100 || !ids.every((i) => idSchema.safeParse(i).success)) {
    return fail("Invalid selection.", { code: "validation" });
  }
  const ctx = await ready();
  if (!ctx.ok) return ctx.error;
  const { data, error } = await ctx.supabase.from("saved_posts").update({ in_inbox: false }).in("id", ids).eq("in_inbox", true).select("id");
  if (error) {
    logger.error("inbox.done_failed", error, { userId: ctx.user.id });
    return fail("Could not update the inbox.", { code: "server" });
  }
  revalidatePath("/", "layout");
  const count = data?.length ?? 0;
  return ok({ count }, `${count} ${count === 1 ? "post" : "posts"} marked as done`);
}
