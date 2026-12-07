"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { logger } from "@/lib/logger";
import { getSessionUser } from "@/server/auth";
import { consumeRateLimit } from "@/server/rate-limit";
import { getCurrentSpace, inSpace, VIEW_ONLY } from "@/server/workspace";
import { pluralize } from "@/lib/utils";

const MAX = 100;
const idSchema = z.uuid();
const idsSchema = z.array(idSchema).min(1).max(MAX);

const opSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("move"), collectionId: idSchema.nullable() }),
  z.object({ kind: z.literal("favorite"), value: z.boolean() }),
  z.object({ kind: z.literal("archive"), value: z.boolean() }),
  z.object({ kind: z.literal("tag"), tagId: idSchema }),
  z.object({ kind: z.literal("delete") }),
]);
export type BulkOp = z.infer<typeof opSchema>;

/** Enough to put things back as they were, including which posts were in the inbox. */
const inbox = z.array(idSchema).max(MAX);
const undoSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("collections"), items: z.array(z.object({ id: idSchema, collectionId: idSchema.nullable() })).max(MAX), inbox }),
  z.object({ kind: z.literal("favorite"), items: z.array(z.object({ id: idSchema, value: z.boolean() })).max(MAX), inbox }),
  z.object({ kind: z.literal("archive"), items: z.array(z.object({ id: idSchema, value: z.boolean() })).max(MAX), inbox }),
  z.object({ kind: z.literal("untag"), tagId: idSchema, ids: z.array(idSchema).max(MAX) }),
]);
export type BulkUndo = z.infer<typeof undoSchema>;

type Ctx =
  | { ok: false; error: ActionResult<never> }
  | {
      ok: true;
      user: NonNullable<Awaited<ReturnType<typeof getSessionUser>>>;
      space: Awaited<ReturnType<typeof getCurrentSpace>>;
      supabase: Awaited<ReturnType<typeof createClient>>;
    };

async function context(): Promise<Ctx> {
  const user = await getSessionUser();
  if (!user) return { ok: false, error: fail("You're signed out. Sign in again.", { code: "unauthorized" }) };
  const space = await getCurrentSpace();
  if (!space.canEdit) return { ok: false, error: fail(VIEW_ONLY, { code: "unauthorized" }) };
  const supabase = await createClient();
  if (!(await consumeRateLimit(supabase, "post.write"))) {
    return { ok: false, error: fail("Too many changes at once. Wait a minute and try again.", { code: "rate_limited" }) };
  }
  return { ok: true, user, space, supabase };
}

/**
 * Apply one action to several posts of the current library. RLS decides what
 * may change; posts outside the current library are ignored, never touched.
 */
export async function bulkUpdatePosts(ids: string[], op: BulkOp): Promise<ActionResult<{ count: number; undo: BulkUndo | null }>> {
  const parsedIds = idsSchema.safeParse(ids);
  const parsedOp = opSchema.safeParse(op);
  if (!parsedIds.success) return fail(`Select between 1 and ${MAX} posts.`, { code: "validation" });
  if (!parsedOp.success) return fail("Unknown action.", { code: "validation" });
  const ctx = await context();
  if (!ctx.ok) return ctx.error;
  const { supabase, space, user } = ctx;
  const o = parsedOp.data;

  // Current state of the selected posts in this library (also the undo snapshot).
  const { data: rows, error: readError } = await inSpace(
    supabase.from("saved_posts").select("id,collection_id,is_favorite,is_archived,in_inbox").in("id", [...new Set(parsedIds.data)]),
    space,
  );
  if (readError) {
    logger.error("bulk.read_failed", readError, { userId: user.id });
    return fail("Could not update the posts.", { code: "server" });
  }
  if (!rows?.length) return fail("Those posts are no longer in this library.", { code: "not_found" });
  const target = rows.map((r) => r.id);
  const wasInInbox = rows.filter((r) => r.in_inbox).map((r) => r.id);
  const n = (count: number) => pluralize(count, "item");

  try {
    switch (o.kind) {
      case "move": {
        const { error } = await supabase.from("saved_posts").update({ collection_id: o.collectionId }).in("id", target);
        if (error) throw error;
        revalidatePath("/", "layout");
        return ok(
          { count: target.length, undo: { kind: "collections", items: rows.map((r) => ({ id: r.id, collectionId: r.collection_id })), inbox: wasInInbox } },
          o.collectionId ? `Moved ${n(target.length)}` : `Moved ${n(target.length)} to Unsorted`,
        );
      }
      case "favorite":
      case "archive": {
        const column = o.kind === "favorite" ? "is_favorite" : "is_archived";
        const patch = o.kind === "favorite" ? { is_favorite: o.value } : { is_archived: o.value };
        const { error } = await supabase.from("saved_posts").update(patch).in("id", target);
        if (error) throw error;
        revalidatePath("/", "layout");
        const label = o.kind === "favorite" ? (o.value ? "Added to favorites" : "Removed from favorites") : o.value ? "Archived" : "Restored";
        return ok(
          { count: target.length, undo: { kind: o.kind, items: rows.map((r) => ({ id: r.id, value: r[column] })), inbox: wasInInbox } },
          `${label}: ${n(target.length)}`,
        );
      }
      case "tag": {
        const { data: had, error: hadError } = await supabase.from("post_tags").select("post_id").eq("tag_id", o.tagId).in("post_id", target);
        if (hadError) throw hadError;
        const already = new Set((had ?? []).map((h) => h.post_id));
        const fresh = target.filter((id) => !already.has(id));
        if (fresh.length) {
          const { error } = await supabase.from("post_tags").insert(fresh.map((post_id) => ({ post_id, tag_id: o.tagId })));
          if (error) throw error;
        }
        revalidatePath("/", "layout");
        return ok({ count: fresh.length, undo: fresh.length ? { kind: "untag", tagId: o.tagId, ids: fresh } : null }, fresh.length ? `Tagged ${n(fresh.length)}` : "They already had that tag");
      }
      case "delete": {
        const { data, error } = await supabase.from("saved_posts").delete().in("id", target).select("id");
        if (error) throw error;
        revalidatePath("/", "layout");
        return ok({ count: data?.length ?? 0, undo: null }, `Deleted ${n(data?.length ?? 0)}`);
      }
    }
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "23503") return fail("That collection or tag no longer exists.", { code: "validation" });
    if (code === "42501") return fail("You don't have permission to change some of these posts.", { code: "unauthorized" });
    logger.error("bulk.update_failed", e, { userId: user.id, op: o.kind });
    return fail("Could not update the posts.", { code: "server" });
  }
}

/** Undo a bulk action (not delete, which asks for confirmation first). */
export async function undoBulkUpdate(undo: BulkUndo): Promise<ActionResult<null>> {
  const parsed = undoSchema.safeParse(undo);
  if (!parsed.success) return fail("Nothing to undo.", { code: "validation" });
  const ctx = await context();
  if (!ctx.ok) return ctx.error;
  const { supabase, space, user } = ctx;
  const u = parsed.data;
  try {
    if (u.kind === "untag") {
      const { error } = await supabase.from("post_tags").delete().eq("tag_id", u.tagId).in("post_id", u.ids);
      if (error) throw error;
    } else {
      // Group by the old value so each group is one update.
      const groups = new Map<string, string[]>();
      for (const it of u.items) {
        const key = JSON.stringify("collectionId" in it ? it.collectionId : it.value);
        groups.set(key, [...(groups.get(key) ?? []), it.id]);
      }
      for (const [key, ids] of groups) {
        const value = JSON.parse(key) as string | null | boolean;
        const patch = u.kind === "collections" ? { collection_id: value as string | null } : u.kind === "favorite" ? { is_favorite: value as boolean } : { is_archived: value as boolean };
        const { error } = await inSpace(supabase.from("saved_posts").update(patch).in("id", ids), space);
        if (error) throw error;
      }
      // Filing or archiving took these out of the inbox; put them back (after the collection is restored).
      if (u.inbox.length) {
        const { error } = await inSpace(supabase.from("saved_posts").update({ in_inbox: true }).in("id", u.inbox), space);
        if (error) throw error;
      }
    }
  } catch (e) {
    logger.error("bulk.undo_failed", e, { userId: user.id });
    return fail("Could not undo.", { code: "server" });
  }
  revalidatePath("/", "layout");
  return ok(null, "Undone");
}
