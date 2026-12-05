"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { fail, ok, zodFieldErrors, type ActionResult } from "@/lib/action-result";
import { inviteEmailSchema } from "@/lib/shared-collection";
import { workspaceInputSchema, type InviteRole, type WorkspaceInput } from "@/lib/workspaces";
import { logger } from "@/lib/logger";
import { getSessionUser } from "@/server/auth";
import { getWorkspaceSpace, WORKSPACE_COOKIE } from "@/server/workspace";

const idSchema = z.uuid();
const roleSchema = z.enum(["admin", "editor", "viewer"]);
const SIGNED_OUT = "You're signed out. Sign in again.";

type DbError = { code?: string; message?: string };

function dbFailure(error: DbError, fallback: string): ActionResult<never> {
  switch (error.message) {
    case "rate limited":
      return fail("Too many changes at once. Try again later.", { code: "rate_limited" });
    case "workspace limit reached":
      return fail("You can own up to 20 workspaces.", { code: "validation" });
    case "member limit reached":
      return fail("A workspace can have up to 100 members and invitations.", { code: "validation" });
    case "already a member":
      return fail("That person is already a member.", { code: "duplicate", fieldErrors: { email: "Already a member." } });
    case "invalid email":
      return fail("Enter a valid email address.", { code: "validation", fieldErrors: { email: "Enter a valid email address." } });
    case "only the owner can add admins":
    case "not allowed":
      return fail("Your role doesn't allow that.", { code: "unauthorized" });
    case "the owner can't leave; delete the workspace instead":
      return fail("The owner can't leave. Delete the workspace instead.", { code: "validation" });
  }
  if (error.code === "P0002") return fail("Not found, or you no longer have access.", { code: "not_found" });
  return fail(fallback, { code: "server" });
}

async function setSpaceCookie(workspaceId: string | null) {
  const jar = await cookies();
  if (!workspaceId) jar.delete(WORKSPACE_COOKIE);
  else
    jar.set(WORKSPACE_COOKIE, workspaceId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
}

/** Switch the app to a workspace (checked for membership), or back to the personal library (null). */
export async function switchSpace(workspaceId: string | null): Promise<ActionResult<{ id: string | null }>> {
  if (!(await getSessionUser())) return fail(SIGNED_OUT, { code: "unauthorized" });
  if (workspaceId !== null) {
    if (!idSchema.safeParse(workspaceId).success) return fail("Invalid workspace.", { code: "validation" });
    if (!(await getWorkspaceSpace(workspaceId))) return fail("You're not a member of that workspace.", { code: "not_found" });
  }
  await setSpaceCookie(workspaceId);
  revalidatePath("/", "layout");
  return ok({ id: workspaceId });
}

export async function createWorkspace(input: WorkspaceInput): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return fail(SIGNED_OUT, { code: "unauthorized" });
  const parsed = workspaceInputSchema.safeParse(input);
  if (!parsed.success) return fail("Please fix the highlighted fields.", { code: "validation", fieldErrors: zodFieldErrors(parsed.error.issues) });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_workspace", {
    p_name: parsed.data.name,
    p_kind: parsed.data.kind,
    p_description: parsed.data.description ?? undefined,
  });
  if (error || !data) {
    if (error) logger.error("workspace.create_failed", error, { userId: user.id });
    return dbFailure(error ?? {}, "Could not create the workspace.");
  }
  await setSpaceCookie(data);
  revalidatePath("/", "layout");
  return ok({ id: data }, "Workspace created");
}

export async function updateWorkspace(id: string, input: WorkspaceInput): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return fail(SIGNED_OUT, { code: "unauthorized" });
  if (!idSchema.safeParse(id).success) return fail("Invalid workspace.", { code: "validation" });
  const parsed = workspaceInputSchema.safeParse(input);
  if (!parsed.success) return fail("Please fix the highlighted fields.", { code: "validation", fieldErrors: zodFieldErrors(parsed.error.issues) });
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspaces")
    .update({ name: parsed.data.name, kind: parsed.data.kind, description: parsed.data.description ?? null })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) {
    logger.error("workspace.update_failed", error, { userId: user.id });
    return fail("Could not save the workspace.", { code: "server" });
  }
  if (!data) return fail("Only owners and admins can change the workspace.", { code: "unauthorized" });
  revalidatePath("/", "layout");
  return ok({ id }, "Workspace saved");
}

/** Owner only (RLS). Deletes every collection, post and tag in it. */
export async function deleteWorkspace(id: string): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return fail(SIGNED_OUT, { code: "unauthorized" });
  if (!idSchema.safeParse(id).success) return fail("Invalid workspace.", { code: "validation" });
  const supabase = await createClient();
  const { data, error } = await supabase.from("workspaces").delete().eq("id", id).select("id").maybeSingle();
  if (error) {
    logger.error("workspace.delete_failed", error, { userId: user.id });
    return fail("Could not delete the workspace.", { code: "server" });
  }
  if (!data) return fail("Only the owner can delete the workspace.", { code: "unauthorized" });
  await setSpaceCookie(null);
  revalidatePath("/", "layout");
  return ok({ id }, "Workspace deleted");
}

export async function inviteToWorkspace(workspaceId: string, email: string, role: InviteRole): Promise<ActionResult<{ email: string }>> {
  const user = await getSessionUser();
  if (!user) return fail(SIGNED_OUT, { code: "unauthorized" });
  if (!idSchema.safeParse(workspaceId).success || !roleSchema.safeParse(role).success) return fail("Invalid request.", { code: "validation" });
  const parsed = inviteEmailSchema.safeParse(email);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "Enter a valid email address.";
    return fail(message, { code: "validation", fieldErrors: { email: message } });
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("invite_to_workspace", { p_workspace_id: workspaceId, p_email: parsed.data, p_role: role });
  if (error) {
    if (error.code !== "23505") logger.error("workspace.invite_failed", error, { userId: user.id });
    return dbFailure(error, "Could not invite them.");
  }
  revalidatePath("/workspace");
  return ok({ email: parsed.data }, `Invited ${parsed.data}. They'll see it under “Shared with you” after signing in with that email.`);
}

export async function cancelWorkspaceInvite(inviteId: string): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return fail(SIGNED_OUT, { code: "unauthorized" });
  if (!idSchema.safeParse(inviteId).success) return fail("Invalid invitation.", { code: "validation" });
  const supabase = await createClient();
  const { data, error } = await supabase.from("workspace_invites").delete().eq("id", inviteId).select("id").maybeSingle();
  if (error) {
    logger.error("workspace.cancel_failed", error, { userId: user.id });
    return fail("Could not cancel the invitation.", { code: "server" });
  }
  if (!data) return fail("Invitation not found.", { code: "not_found" });
  revalidatePath("/workspace");
  return ok({ id: inviteId }, "Invitation cancelled");
}

export async function setMemberRole(workspaceId: string, userId: string, role: InviteRole): Promise<ActionResult<{ userId: string }>> {
  const user = await getSessionUser();
  if (!user) return fail(SIGNED_OUT, { code: "unauthorized" });
  if (!idSchema.safeParse(workspaceId).success || !idSchema.safeParse(userId).success || !roleSchema.safeParse(role).success) {
    return fail("Invalid request.", { code: "validation" });
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_workspace_member_role", { p_workspace_id: workspaceId, p_user_id: userId, p_role: role });
  if (error) {
    logger.warn("workspace.role_failed", { code: error.code, message: error.message });
    return dbFailure(error, "Could not change the role.");
  }
  revalidatePath("/workspace");
  return ok({ userId }, "Role updated");
}

/** Remove a member (owner/admin), or leave when userId is yourself. */
export async function removeWorkspaceMember(workspaceId: string, userId: string): Promise<ActionResult<{ userId: string; left: boolean }>> {
  const user = await getSessionUser();
  if (!user) return fail(SIGNED_OUT, { code: "unauthorized" });
  if (!idSchema.safeParse(workspaceId).success || !idSchema.safeParse(userId).success) return fail("Invalid request.", { code: "validation" });
  const supabase = await createClient();
  const { error } = await supabase.rpc("remove_workspace_member", { p_workspace_id: workspaceId, p_user_id: userId });
  if (error) {
    logger.warn("workspace.remove_failed", { code: error.code, message: error.message });
    return dbFailure(error, "Could not remove them.");
  }
  const left = userId === user.id;
  if (left) await setSpaceCookie(null);
  revalidatePath("/", "layout");
  return ok({ userId, left }, left ? "You left the workspace" : "Member removed");
}

export async function leaveWorkspace(workspaceId: string) {
  const user = await getSessionUser();
  if (!user) return fail(SIGNED_OUT, { code: "unauthorized" });
  return removeWorkspaceMember(workspaceId, user.id);
}

export async function respondToWorkspaceInvite(inviteId: string, accept: boolean): Promise<ActionResult<{ workspaceId: string | null }>> {
  const user = await getSessionUser();
  if (!user) return fail(SIGNED_OUT, { code: "unauthorized" });
  if (!idSchema.safeParse(inviteId).success) return fail("Invalid invitation.", { code: "validation" });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("respond_workspace_invite", { p_invite_id: inviteId, p_accept: accept === true });
  if (error) {
    if (error.code === "P0002") return fail("This invitation is no longer available.", { code: "not_found" });
    logger.error("workspace.respond_failed", error, { userId: user.id });
    return fail("Could not answer the invitation.", { code: "server" });
  }
  if (data) await setSpaceCookie(data);
  revalidatePath("/", "layout");
  return ok({ workspaceId: data ?? null }, accept ? "You joined the workspace" : "Invitation declined");
}
