"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { tagInputSchema } from "@/lib/validation";
import { fail, ok, zodFieldErrors, type ActionResult } from "@/lib/action-result";
import { logger } from "@/lib/logger";
import { getSessionUser } from "@/server/auth";
import { consumeRateLimit } from "@/server/rate-limit";
import { getCurrentSpace, inSpace, VIEW_ONLY } from "@/server/workspace";

const idSchema = z.uuid();
type TagInput = z.input<typeof tagInputSchema>;
export type CreatedTag = { id: string; name: string; color: string };

const DUPLICATE_NAME = "A tag with this name already exists.";

export async function createTag(input: TagInput): Promise<ActionResult<CreatedTag>> {
  const user = await getSessionUser();
  if (!user) return fail("You're signed out. Sign in again.", { code: "unauthorized" });
  const parsed = tagInputSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Please fix the highlighted fields.", { code: "validation", fieldErrors: zodFieldErrors(parsed.error.issues) });
  }
  const space = await getCurrentSpace();
  if (!space.canEdit) return fail(VIEW_ONLY, { code: "unauthorized" });
  const supabase = await createClient();
  if (!(await consumeRateLimit(supabase, "tag.write"))) {
    return fail("Too many changes at once. Wait a minute and try again.", { code: "rate_limited" });
  }
  const { data, error } = await supabase
    .from("tags")
    .insert({ ...parsed.data, user_id: user.id, workspace_id: space.id })
    .select("id,name,color")
    .single();
  if (error) {
    if (error.code === "23505") {
      // Idempotent create: return the existing tag so "type a tag + Enter" never fails.
      const { data: existing } = await inSpace(supabase.from("tags").select("id,name,color"), space).ilike("name", parsed.data.name.replace(/[\\%_]/g, "\\$&")).maybeSingle();
      if (existing) return ok(existing);
      return fail(DUPLICATE_NAME, { code: "duplicate", fieldErrors: { name: DUPLICATE_NAME } });
    }
    logger.error("tags.create_failed", error, { userId: user.id });
    return fail("Could not create the tag.", { code: "server" });
  }
  revalidatePath("/", "layout");
  return ok(data, "Tag created");
}

export async function updateTag(id: string, input: TagInput): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return fail("You're signed out. Sign in again.", { code: "unauthorized" });
  if (!idSchema.safeParse(id).success) return fail("Invalid tag.", { code: "validation" });
  const parsed = tagInputSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Please fix the highlighted fields.", { code: "validation", fieldErrors: zodFieldErrors(parsed.error.issues) });
  }
  const supabase = await createClient();
  if (!(await consumeRateLimit(supabase, "tag.write"))) {
    return fail("Too many changes at once. Wait a minute and try again.", { code: "rate_limited" });
  }
  const { data, error } = await supabase.from("tags").update(parsed.data).eq("id", id).select("id").maybeSingle();
  if (error) {
    if (error.code === "23505") return fail(DUPLICATE_NAME, { code: "duplicate", fieldErrors: { name: DUPLICATE_NAME } });
    logger.error("tags.update_failed", error, { userId: user.id });
    return fail("Could not update the tag.", { code: "server" });
  }
  if (!data) return fail("Tag not found.", { code: "not_found" });
  revalidatePath("/", "layout");
  return ok({ id }, "Tag updated");
}

export async function deleteTag(id: string): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return fail("You're signed out. Sign in again.", { code: "unauthorized" });
  if (!idSchema.safeParse(id).success) return fail("Invalid tag.", { code: "validation" });
  const supabase = await createClient();
  const { data, error } = await supabase.from("tags").delete().eq("id", id).select("id").maybeSingle();
  if (error) {
    logger.error("tags.delete_failed", error, { userId: user.id });
    return fail("Could not delete the tag.", { code: "server" });
  }
  if (!data) return fail("Tag not found.", { code: "not_found" });
  revalidatePath("/", "layout");
  return ok({ id }, "Tag deleted");
}
