"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { intakeLink, type Resolution } from "@/server/link-intake";
import { postInputSchema, postUpdateSchema, type PostInput } from "@/lib/validation";
import { fail, ok, zodFieldErrors, type ActionResult } from "@/lib/action-result";
import { logger } from "@/lib/logger";
import { getSessionUser } from "@/server/auth";
import { consumeRateLimit } from "@/server/rate-limit";
import { getLinkPreview } from "@/server/link-metadata";
import { isLinkedInHost } from "@/lib/linkedin-url";
import { parseStoredPreview, type LinkPreview } from "@/lib/link-preview";
import type { Json } from "@/lib/types/database";
import { getCurrentSpace, VIEW_ONLY, type Space } from "@/server/workspace";

const idSchema = z.uuid();

function revalidateApp() {
  revalidatePath("/", "layout");
}

async function authed() {
  const user = await getSessionUser();
  if (!user) return null;
  return { user, supabase: await createClient() };
}

export interface DuplicateInfo {
  id: string;
  title: string;
}

/** Duplicates are per library: the personal one, or one workspace. */
async function findDuplicate(
  supabase: Awaited<ReturnType<typeof createClient>>,
  canonicalKey: string,
  workspaceId: string | null,
  excludeId?: string,
): Promise<DuplicateInfo | null> {
  let q = supabase.from("saved_posts").select("id,title").eq("canonical_key", canonicalKey).limit(1);
  q = workspaceId ? q.eq("workspace_id", workspaceId) : q.is("workspace_id", null);
  if (excludeId) q = q.neq("id", excludeId);
  const { data } = await q.maybeSingle();
  return data ?? null;
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

function intake(supabase: Supabase, url: string, originalUrl?: string | null) {
  return intakeLink(String(url ?? ""), { originalUrl, allowResolve: () => consumeRateLimit(supabase, "link.resolve") });
}

/**
 * Fetch and store a saved link's public preview (D-037) after the response is sent, with the
 * user's own access (RLS). LinkedIn links are skipped: LinkedIn is never requested.
 */
function storePreviewLater(supabase: Supabase, postId: string, url: string) {
  try {
    if (isLinkedInHost(new URL(url).hostname)) return;
  } catch {
    return;
  }
  after(async () => {
    const preview = await getLinkPreview(url, () => consumeRateLimit(supabase, "link.preview"));
    if (preview === undefined) return;
    const { error } = await supabase
      .from("saved_posts")
      .update({ preview: preview as Json, preview_fetched_at: new Date().toISOString() })
      .eq("id", postId)
      .eq("url", url); // unless the link was changed meanwhile
    if (error) logger.error("posts.preview_store_failed", error);
  });
}

export interface UrlCheck {
  url: string;
  originalUrl: string | null;
  resolution: Resolution;
  suggestedTitle: string;
  author: string | null;
  duplicate: DuplicateInfo | null;
}

/** Live check while typing a URL in the form: validates, resolves short links, finds duplicates. */
export async function checkPostUrl(url: string, excludeId?: string): Promise<ActionResult<UrlCheck>> {
  const ctx = await authed();
  if (!ctx) return fail("You're signed out. Sign in again.", { code: "unauthorized" });
  const parsed = await intake(ctx.supabase, url);
  if (!parsed.ok) return fail(parsed.error, { code: "validation", fieldErrors: { url: parsed.error } });
  const exclude = excludeId && idSchema.safeParse(excludeId).success ? excludeId : undefined;
  const link = parsed.value;
  const workspaceId = exclude ? await postSpace(ctx.supabase, exclude) : (await getCurrentSpace()).id;
  const duplicate = await findDuplicate(ctx.supabase, link.canonicalKey, workspaceId ?? null, exclude);
  return ok({
    url: link.url,
    originalUrl: link.originalUrl,
    resolution: link.resolution,
    suggestedTitle: link.suggestedTitle,
    author: link.author,
    duplicate,
  });
}

async function applyTags(supabase: Awaited<ReturnType<typeof createClient>>, postId: string, tagIds: string[]) {
  const { error } = await supabase.rpc("set_post_tags", { p_post_id: postId, p_tag_ids: tagIds });
  return error;
}

/** The library (workspace id, or null for personal) a post lives in. */
async function postSpace(supabase: Supabase, postId: string): Promise<string | null | undefined> {
  const { data } = await supabase.from("saved_posts").select("workspace_id").eq("id", postId).maybeSingle();
  return data ? data.workspace_id : undefined;
}

function duplicateFail(dup: DuplicateInfo) {
  return fail(`Already saved as “${dup.title}”.`, {
    code: "duplicate",
    fieldErrors: { url: "This link is already in this library." },
    meta: { postId: dup.id, title: dup.title },
  });
}

export async function createPost(input: PostInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await authed();
  if (!ctx) return fail("You're signed out. Sign in again.", { code: "unauthorized" });
  const { supabase, user } = ctx;
  const space: Space = await getCurrentSpace();
  if (!space.canEdit) return fail(VIEW_ONLY, { code: "unauthorized" });

  const parsedInput = postInputSchema.safeParse(input);
  if (!parsedInput.success) {
    return fail("Please fix the highlighted fields.", { code: "validation", fieldErrors: zodFieldErrors(parsedInput.error.issues) });
  }
  const v = parsedInput.data;
  const url = await intake(supabase, v.url, v.originalUrl);
  if (!url.ok) return fail(url.error, { code: "validation", fieldErrors: { url: url.error } });

  if (!(await consumeRateLimit(supabase, "post.create"))) {
    return fail("You're saving posts very quickly. Wait a minute and try again.", { code: "rate_limited" });
  }

  const dup = await findDuplicate(supabase, url.value.canonicalKey, space.id);
  if (dup) return duplicateFail(dup);

  const { data, error } = await supabase
    .from("saved_posts")
    .insert({
      user_id: user.id, // for a workspace post the database sets the workspace owner
      workspace_id: space.id,
      url: url.value.url,
      original_url: url.value.originalUrl,
      canonical_key: url.value.canonicalKey,
      title: v.title,
      description: v.description,
      notes: v.notes,
      author_name: v.authorName,
      collection_id: v.collectionId,
      is_favorite: v.isFavorite,
      position: -Date.now() / 1000,
    })
    .select("id")
    .single();

  if (error) {
    if (error.code === "23505") {
      const again = await findDuplicate(supabase, url.value.canonicalKey, space.id);
      if (again) return duplicateFail(again);
    }
    if (error.code === "23503") {
      return fail("That collection no longer exists.", { code: "validation", fieldErrors: { collectionId: "Pick another collection." } });
    }
    logger.error("posts.create_failed", error, { userId: user.id });
    return fail("Could not save the post. Please try again.", { code: "server" });
  }

  if (v.tagIds.length) {
    const tagError = await applyTags(supabase, data.id, v.tagIds);
    if (tagError) {
      logger.error("posts.tags_failed", tagError, { userId: user.id });
      revalidateApp();
      return ok({ id: data.id }, "Post saved, but some tags couldn't be added.");
    }
  }

  storePreviewLater(supabase, data.id, url.value.url);
  logger.info("posts.created", { userId: user.id });
  revalidateApp();
  return ok({ id: data.id }, "Post saved");
}

export async function updatePost(input: PostInput & { id: string }): Promise<ActionResult<{ id: string }>> {
  const ctx = await authed();
  if (!ctx) return fail("You're signed out. Sign in again.", { code: "unauthorized" });
  const { supabase, user } = ctx;

  const parsedInput = postUpdateSchema.safeParse(input);
  if (!parsedInput.success) {
    return fail("Please fix the highlighted fields.", { code: "validation", fieldErrors: zodFieldErrors(parsedInput.error.issues) });
  }
  const v = parsedInput.data;
  const url = await intake(supabase, v.url, v.originalUrl);
  if (!url.ok) return fail(url.error, { code: "validation", fieldErrors: { url: url.error } });

  if (!(await consumeRateLimit(supabase, "post.write"))) {
    return fail("Too many changes at once. Wait a minute and try again.", { code: "rate_limited" });
  }

  const workspaceId = await postSpace(supabase, v.id);
  if (workspaceId === undefined) return fail("Post not found.", { code: "not_found" });
  const dup = await findDuplicate(supabase, url.value.canonicalKey, workspaceId, v.id);
  if (dup) return duplicateFail(dup);
  const { data: before } = await supabase.from("saved_posts").select("url").eq("id", v.id).maybeSingle();
  const linkChanged = Boolean(before && before.url !== url.value.url);

  const { data, error } = await supabase
    .from("saved_posts")
    .update({
      ...(linkChanged ? { preview: null, preview_fetched_at: null } : {}),
      url: url.value.url,
      original_url: url.value.originalUrl,
      canonical_key: url.value.canonicalKey,
      title: v.title,
      description: v.description,
      notes: v.notes,
      author_name: v.authorName,
      collection_id: v.collectionId,
      is_favorite: v.isFavorite,
    })
    .eq("id", v.id)
    .select("id")
    .maybeSingle();

  if (error) {
    if (error.code === "23505") {
      const again = await findDuplicate(supabase, url.value.canonicalKey, workspaceId, v.id);
      if (again) return duplicateFail(again);
    }
    if (error.code === "23503") {
      return fail("That collection no longer exists.", { code: "validation", fieldErrors: { collectionId: "Pick another collection." } });
    }
    logger.error("posts.update_failed", error, { userId: user.id });
    return fail("Could not update the post. Please try again.", { code: "server" });
  }
  if (!data) return fail("Post not found.", { code: "not_found" });
  if (linkChanged) storePreviewLater(supabase, v.id, url.value.url);

  const tagError = await applyTags(supabase, v.id, v.tagIds);
  if (tagError) {
    logger.error("posts.tags_failed", tagError, { userId: user.id });
    revalidateApp();
    return ok({ id: v.id }, "Post updated, but tags couldn't be saved.");
  }

  revalidateApp();
  return ok({ id: v.id }, "Post updated");
}

type PostPatch = { is_favorite?: boolean; is_archived?: boolean; collection_id?: string | null; position?: number; notes?: string | null };

async function patchPost(id: string, patch: PostPatch, successMessage: string): Promise<ActionResult<{ id: string }>> {
  const ctx = await authed();
  if (!ctx) return fail("You're signed out. Sign in again.", { code: "unauthorized" });
  if (!idSchema.safeParse(id).success) return fail("Invalid post.", { code: "validation" });
  if (!(await consumeRateLimit(ctx.supabase, "post.write"))) {
    return fail("Too many changes at once. Wait a minute and try again.", { code: "rate_limited" });
  }
  const { data, error } = await ctx.supabase.from("saved_posts").update(patch).eq("id", id).select("id").maybeSingle();
  if (error) {
    if (error.code === "23503") return fail("That collection no longer exists.", { code: "validation" });
    logger.error("posts.patch_failed", error, { userId: ctx.user.id });
    return fail("Could not update the post.", { code: "server" });
  }
  if (!data) return fail("Post not found.", { code: "not_found" });
  revalidateApp();
  return ok({ id }, successMessage);
}

export async function setFavorite(id: string, value: boolean) {
  return patchPost(id, { is_favorite: Boolean(value) }, value ? "Added to favorites" : "Removed from favorites");
}

export async function setArchived(id: string, value: boolean) {
  return patchPost(id, { is_archived: Boolean(value) }, value ? "Archived" : "Restored from archive");
}

export async function movePost(id: string, collectionId: string | null) {
  if (collectionId !== null && !idSchema.safeParse(collectionId).success) {
    return fail("Invalid collection.", { code: "validation" });
  }
  return patchPost(id, { collection_id: collectionId }, collectionId ? "Moved to collection" : "Removed from collection");
}

const NOTES_MAX = 10_000; // same as postInputSchema.notes

/** Notes autosave from the post page. Empty notes are stored as null. */
export async function setNotes(id: string, notes: string) {
  if (typeof notes !== "string") return fail("Invalid notes.", { code: "validation" });
  const value = notes.trim() ? notes : null;
  if (value && value.length > NOTES_MAX) return fail(`Notes can be up to ${NOTES_MAX.toLocaleString("en")} characters.`, { code: "validation" });
  return patchPost(id, { notes: value }, "Notes saved");
}

/** Custom ordering: client computes a position between neighbours (fractional indexing). */
export async function setPostPosition(id: string, position: number) {
  if (!Number.isFinite(position) || Math.abs(position) > 1e12) return fail("Invalid position.", { code: "validation" });
  return patchPost(id, { position }, "Order updated");
}

export async function deletePost(id: string): Promise<ActionResult<{ id: string }>> {
  const ctx = await authed();
  if (!ctx) return fail("You're signed out. Sign in again.", { code: "unauthorized" });
  if (!idSchema.safeParse(id).success) return fail("Invalid post.", { code: "validation" });
  const { data, error } = await ctx.supabase.from("saved_posts").delete().eq("id", id).select("id").maybeSingle();
  if (error) {
    logger.error("posts.delete_failed", error, { userId: ctx.user.id });
    return fail("Could not delete the post.", { code: "server" });
  }
  if (!data) return fail("Post not found.", { code: "not_found" });
  revalidateApp();
  return ok({ id }, "Post deleted");
}

/** Record that the user opened the original post (powers "recently opened"). Fire-and-forget from the client. */
export async function markOpened(id: string): Promise<ActionResult<null>> {
  const ctx = await authed();
  if (!ctx || !idSchema.safeParse(id).success) return ok(null);
  const { error } = await ctx.supabase.from("saved_posts").update({ last_opened_at: new Date().toISOString() }).eq("id", id);
  if (error) logger.warn("posts.mark_opened_failed", { code: error.code });
  return ok(null);
}

const BACKFILL_BATCH = 6;

/**
 * Previews for items saved before previews existed (D-037), a few at a time as they appear in
 * the library. Only items never tried; LinkedIn links are marked as tried without any request.
 * Editors only (RLS); the per-user preview rate limit applies.
 */
export async function backfillPreviews(ids: string[]): Promise<ActionResult<{ updated: number }>> {
  const ctx = await authed();
  if (!ctx) return fail("You're signed out. Sign in again.", { code: "unauthorized" });
  const valid = (Array.isArray(ids) ? ids : []).filter((id) => idSchema.safeParse(id).success).slice(0, BACKFILL_BATCH);
  if (!valid.length) return ok({ updated: 0 });
  const { data: rows } = await ctx.supabase.from("saved_posts").select("id,url").in("id", valid).is("preview_fetched_at", null);
  const results = await Promise.all(
    (rows ?? []).map(async (row) => {
      let linkedIn = false;
      try {
        linkedIn = isLinkedInHost(new URL(row.url).hostname);
      } catch {
        /* stored URLs are always valid */
      }
      const preview = linkedIn ? null : await getLinkPreview(row.url, () => consumeRateLimit(ctx.supabase, "link.preview"));
      if (preview === undefined) return false; // rate-limited: try again later
      const { data } = await ctx.supabase
        .from("saved_posts")
        .update({ preview: preview as Json, preview_fetched_at: new Date().toISOString() })
        .eq("id", row.id)
        .is("preview_fetched_at", null)
        .select("id")
        .maybeSingle();
      return Boolean(data && preview);
    }),
  );
  return ok({ updated: results.filter(Boolean).length });
}

/**
 * Fetch a saved link's preview now (D-037): for items saved before previews existed, or when
 * the page has changed. Editors only (RLS); LinkedIn links never have one.
 */
export async function refreshPostPreview(id: string): Promise<ActionResult<{ preview: LinkPreview | null }>> {
  const ctx = await authed();
  if (!ctx) return fail("You're signed out. Sign in again.", { code: "unauthorized" });
  if (!idSchema.safeParse(id).success) return fail("Post not found.", { code: "not_found" });
  const { data: post } = await ctx.supabase.from("saved_posts").select("id,url").eq("id", id).maybeSingle();
  if (!post) return fail("Post not found.", { code: "not_found" });
  let linkedIn = false;
  try {
    linkedIn = isLinkedInHost(new URL(post.url).hostname);
  } catch {
    /* stored URLs are always valid */
  }
  if (linkedIn) return ok({ preview: null });
  const preview = await getLinkPreview(post.url, () => consumeRateLimit(ctx.supabase, "link.preview"));
  if (preview === undefined) return fail("Too many previews in the last minute. Try again shortly.", { code: "rate_limited" });
  const { data, error } = await ctx.supabase
    .from("saved_posts")
    .update({ preview: preview as Json, preview_fetched_at: new Date().toISOString() })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error || !data) return fail("Only editors can update this item.", { code: "unauthorized" });
  revalidateApp();
  return ok({ preview: parseStoredPreview(preview) });
}
