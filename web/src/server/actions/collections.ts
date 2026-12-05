"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { collectionInputSchema } from "@/lib/validation";
import { fail, ok, zodFieldErrors, type ActionResult } from "@/lib/action-result";
import { logger } from "@/lib/logger";
import { getSessionUser } from "@/server/auth";
import { consumeRateLimit } from "@/server/rate-limit";
import { getCurrentSpace, inSpace, VIEW_ONLY } from "@/server/workspace";

const idSchema = z.uuid();
type CollectionInput = z.input<typeof collectionInputSchema>;

const DUPLICATE_NAME = "You already have a collection with this name.";

export async function createCollection(input: CollectionInput): Promise<ActionResult<{ id: string; name: string; color: string }>> {
  const user = await getSessionUser();
  if (!user) return fail("You're signed out. Sign in again.", { code: "unauthorized" });
  const parsed = collectionInputSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Please fix the highlighted fields.", { code: "validation", fieldErrors: zodFieldErrors(parsed.error.issues) });
  }
  const space = await getCurrentSpace();
  if (!space.canEdit) return fail(VIEW_ONLY, { code: "unauthorized" });
  const supabase = await createClient();
  if (!(await consumeRateLimit(supabase, "collection.write"))) {
    return fail("Too many changes at once. Wait a minute and try again.", { code: "rate_limited" });
  }
  const { data: last } = await inSpace(supabase.from("collections").select("position"), space)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { data, error } = await supabase
    .from("collections")
    .insert({ ...parsed.data, user_id: user.id, workspace_id: space.id, position: (last?.position ?? 0) + 1 })
    .select("id,name,color")
    .single();
  if (error) {
    if (error.code === "23505") return fail(DUPLICATE_NAME, { code: "duplicate", fieldErrors: { name: DUPLICATE_NAME } });
    logger.error("collections.create_failed", error, { userId: user.id });
    return fail("Could not create the collection.", { code: "server" });
  }
  revalidatePath("/", "layout");
  return ok(data, "Collection created");
}

export async function updateCollection(id: string, input: CollectionInput): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return fail("You're signed out. Sign in again.", { code: "unauthorized" });
  if (!idSchema.safeParse(id).success) return fail("Invalid collection.", { code: "validation" });
  const parsed = collectionInputSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Please fix the highlighted fields.", { code: "validation", fieldErrors: zodFieldErrors(parsed.error.issues) });
  }
  const supabase = await createClient();
  if (!(await consumeRateLimit(supabase, "collection.write"))) {
    return fail("Too many changes at once. Wait a minute and try again.", { code: "rate_limited" });
  }
  const { data, error } = await supabase.from("collections").update(parsed.data).eq("id", id).select("id").maybeSingle();
  if (error) {
    if (error.code === "23505") return fail(DUPLICATE_NAME, { code: "duplicate", fieldErrors: { name: DUPLICATE_NAME } });
    logger.error("collections.update_failed", error, { userId: user.id });
    return fail("Could not update the collection.", { code: "server" });
  }
  if (!data) return fail("Collection not found.", { code: "not_found" });
  revalidatePath("/", "layout");
  return ok({ id }, "Collection updated");
}

/**
 * Delete a collection. Posts are kept by default (they become "Unsorted");
 * pass deletePosts=true to remove them too.
 */
export async function deleteCollection(id: string, deletePosts = false): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return fail("You're signed out. Sign in again.", { code: "unauthorized" });
  if (!idSchema.safeParse(id).success) return fail("Invalid collection.", { code: "validation" });
  const supabase = await createClient();
  if (deletePosts === true) {
    const { error: postsError } = await supabase.from("saved_posts").delete().eq("collection_id", id);
    if (postsError) {
      logger.error("collections.delete_posts_failed", postsError, { userId: user.id });
      return fail("Could not delete the collection's posts.", { code: "server" });
    }
  }
  const { data, error } = await supabase.from("collections").delete().eq("id", id).select("id").maybeSingle();
  if (error) {
    logger.error("collections.delete_failed", error, { userId: user.id });
    return fail("Could not delete the collection.", { code: "server" });
  }
  if (!data) return fail("Collection not found.", { code: "not_found" });
  revalidatePath("/", "layout");
  return ok({ id }, "Collection deleted");
}

/** Called when a collection page is viewed: powers "recently accessed collections". */
export async function touchCollection(id: string): Promise<void> {
  const user = await getSessionUser();
  if (!user || !idSchema.safeParse(id).success) return;
  const supabase = await createClient();
  const { error } = await supabase.from("collections").update({ last_accessed_at: new Date().toISOString() }).eq("id", id);
  if (error) logger.warn("collections.touch_failed", { code: error.code });
}
