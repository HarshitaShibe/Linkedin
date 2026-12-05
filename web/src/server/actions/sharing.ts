"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { inviteEmailSchema } from "@/lib/shared-collection";
import { logger } from "@/lib/logger";
import { getSessionUser } from "@/server/auth";
import { getShareState, type ShareState } from "@/server/sharing";

const idSchema = z.uuid();
const SIGNED_OUT = "You're signed out. Sign in again.";

function dbFailure(error: { code?: string; message?: string }, fallback: string): ActionResult<never> {
  if (error.code === "P0002") return fail("Collection not found.", { code: "not_found" });
  if (error.message === "rate limited") return fail("Too many changes at once. Try again later.", { code: "rate_limited" });
  if (error.message === "share limit reached") return fail("A collection can be shared with up to 50 people.", { code: "validation" });
  if (error.message === "cannot invite yourself") return fail("That's your own email address.", { code: "validation" });
  if (error.message === "invalid email") return fail("Enter a valid email address.", { code: "validation" });
  return fail(fallback, { code: "server" });
}

/** Load the owner's share settings (for the Share dialog). */
export async function loadShareState(collectionId: string): Promise<ActionResult<ShareState>> {
  if (!(await getSessionUser())) return fail(SIGNED_OUT, { code: "unauthorized" });
  if (!idSchema.safeParse(collectionId).success) return fail("Invalid collection.", { code: "validation" });
  return ok(await getShareState(collectionId));
}

/** Turn the "anyone with the link" share on, off, or replace the link. */
export async function setShareLink(collectionId: string, action: "enable" | "reset" | "disable"): Promise<ActionResult<{ token: string | null }>> {
  const user = await getSessionUser();
  if (!user) return fail(SIGNED_OUT, { code: "unauthorized" });
  if (!idSchema.safeParse(collectionId).success || !["enable", "reset", "disable"].includes(action)) {
    return fail("Invalid request.", { code: "validation" });
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("set_collection_share_link", { p_collection_id: collectionId, p_action: action });
  if (error) {
    logger.error("sharing.link_failed", error, { userId: user.id });
    return dbFailure(error, "Could not change the link.");
  }
  const message = action === "disable" ? "Link turned off" : action === "reset" ? "New link created. The old one no longer works." : "Link sharing on";
  revalidatePath("/", "layout");
  return ok({ token: data ?? null }, message);
}

export async function inviteToCollection(collectionId: string, email: string): Promise<ActionResult<{ email: string }>> {
  const user = await getSessionUser();
  if (!user) return fail(SIGNED_OUT, { code: "unauthorized" });
  if (!idSchema.safeParse(collectionId).success) return fail("Invalid collection.", { code: "validation" });
  const parsed = inviteEmailSchema.safeParse(email);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Enter a valid email address.", { code: "validation", fieldErrors: { email: parsed.error.issues[0]?.message } });
  const supabase = await createClient();
  const { error } = await supabase.rpc("invite_to_collection", { p_collection_id: collectionId, p_email: parsed.data });
  if (error) {
    if (error.message !== "cannot invite yourself") logger.error("sharing.invite_failed", error, { userId: user.id });
    return dbFailure(error, "Could not send the invitation.");
  }
  revalidatePath("/", "layout");
  return ok({ email: parsed.data }, `Invited ${parsed.data}. They'll see it under “Shared with you” after signing in with that email.`);
}

export async function cancelInvite(inviteId: string): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return fail(SIGNED_OUT, { code: "unauthorized" });
  if (!idSchema.safeParse(inviteId).success) return fail("Invalid invitation.", { code: "validation" });
  const supabase = await createClient();
  const { data, error } = await supabase.from("collection_invites").delete().eq("id", inviteId).select("id").maybeSingle();
  if (error) {
    logger.error("sharing.cancel_failed", error, { userId: user.id });
    return fail("Could not cancel the invitation.", { code: "server" });
  }
  if (!data) return fail("Invitation not found.", { code: "not_found" });
  revalidatePath("/", "layout");
  return ok({ id: inviteId }, "Invitation cancelled");
}

/** Owner removes a member, or a member leaves (user_id = self). RLS allows only these two. */
export async function removeMember(collectionId: string, userId: string): Promise<ActionResult<{ userId: string }>> {
  const user = await getSessionUser();
  if (!user) return fail(SIGNED_OUT, { code: "unauthorized" });
  if (!idSchema.safeParse(collectionId).success || !idSchema.safeParse(userId).success) return fail("Invalid request.", { code: "validation" });
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("collection_members")
    .delete()
    .eq("collection_id", collectionId)
    .eq("user_id", userId)
    .select("user_id")
    .maybeSingle();
  if (error) {
    logger.error("sharing.remove_failed", error, { userId: user.id });
    return fail("Could not remove access.", { code: "server" });
  }
  if (!data) return fail("Not found.", { code: "not_found" });
  revalidatePath("/", "layout");
  return ok({ userId }, userId === user.id ? "You left the collection" : "Access removed");
}

export async function respondToInvite(inviteId: string, accept: boolean): Promise<ActionResult<{ collectionId: string | null }>> {
  const user = await getSessionUser();
  if (!user) return fail(SIGNED_OUT, { code: "unauthorized" });
  if (!idSchema.safeParse(inviteId).success) return fail("Invalid invitation.", { code: "validation" });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("respond_collection_invite", { p_invite_id: inviteId, p_accept: accept === true });
  if (error) {
    if (error.code === "P0002") return fail("This invitation is no longer available.", { code: "not_found" });
    logger.error("sharing.respond_failed", error, { userId: user.id });
    return fail("Could not answer the invitation.", { code: "server" });
  }
  revalidatePath("/", "layout");
  return ok({ collectionId: data ?? null }, accept ? "Invitation accepted" : "Invitation declined");
}

/** The signed-in member leaves a collection shared with them. */
export async function leaveCollection(collectionId: string): Promise<ActionResult<{ userId: string }>> {
  const user = await getSessionUser();
  if (!user) return fail(SIGNED_OUT, { code: "unauthorized" });
  return removeMember(collectionId, user.id);
}
