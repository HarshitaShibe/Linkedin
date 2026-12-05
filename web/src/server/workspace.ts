import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { logger } from "@/lib/logger";
import { getSessionUser } from "@/server/auth";
import type { WorkspaceKind, WorkspaceRole } from "@/lib/workspaces";

/** Which library the app is showing: the personal one, or a workspace the user belongs to. */
export const WORKSPACE_COOKIE = "ps_workspace";

export type Space =
  | { type: "personal"; id: null; role: "owner"; canEdit: true }
  | { type: "workspace"; id: string; name: string; kind: WorkspaceKind; role: WorkspaceRole; canEdit: boolean; canManage: boolean; isOwner: boolean };

export const PERSONAL: Space = { type: "personal", id: null, role: "owner", canEdit: true };

/**
 * The current space, from a cookie. The cookie is only a preference: membership
 * is checked here (RLS + workspace_role), and every query is still enforced by RLS.
 */
export const getCurrentSpace = cache(async (): Promise<Space> => {
  const id = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  if (!id || !z.uuid().safeParse(id).success) return PERSONAL;
  return (await getWorkspaceSpace(id)) ?? PERSONAL;
});

export async function getWorkspaceSpace(id: string): Promise<Space | null> {
  const supabase = await createClient();
  const [{ data: ws, error }, { data: role }] = await Promise.all([
    supabase.from("workspaces").select("id,name,kind").eq("id", id).maybeSingle(),
    supabase.rpc("workspace_role", { p_workspace_id: id }),
  ]);
  if (error) logger.warn("workspace.lookup_failed", { code: error.code });
  if (!ws || !role) return null;
  const r = role as WorkspaceRole;
  return {
    type: "workspace",
    id: ws.id,
    name: ws.name,
    kind: ws.kind as WorkspaceKind,
    role: r,
    canEdit: r !== "viewer",
    canManage: r === "owner" || r === "admin",
    isOwner: r === "owner",
  };
}

/** Limit a query on collections/saved_posts/tags to one space. */
export function inSpace<Q>(query: Q, space: Space): Q {
  const q = query as unknown as { eq(column: string, value: string): Q; is(column: string, value: null): Q };
  return space.id ? q.eq("workspace_id", space.id) : q.is("workspace_id", null);
}

export const VIEW_ONLY = "You have view-only access to this workspace.";

export const listMyWorkspaces = cache(async () => {
  const user = await getSessionUser();
  if (!user) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspace_members")
    .select("role, workspace:workspaces(id,name,kind)")
    .eq("user_id", user.id)
    .order("created_at", { ascending: true });
  if (error) logger.error("workspace.list_failed", error);
  return (data ?? [])
    .filter((m) => m.workspace)
    .map((m) => ({ id: m.workspace!.id, name: m.workspace!.name, kind: m.workspace!.kind as WorkspaceKind, role: m.role as WorkspaceRole }));
});
