import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/server/auth";
import { getCurrentSpace } from "@/server/workspace";
import { WorkspaceSettings } from "@/components/app/workspace-settings";
import type { WorkspaceKind, WorkspaceRole } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Workspace" };

export default async function WorkspacePage() {
  const user = await requireUser();
  const space = await getCurrentSpace();
  if (space.type !== "workspace") redirect("/dashboard");

  const supabase = await createClient();
  const [ws, members, invites] = await Promise.all([
    supabase.from("workspaces").select("id,name,kind,description,created_at").eq("id", space.id).single(),
    supabase.from("workspace_members").select("user_id,email,role,created_at").eq("workspace_id", space.id).order("created_at"),
    // RLS: only owners and admins see invitations.
    supabase.from("workspace_invites").select("id,email,role,created_at").eq("workspace_id", space.id).order("created_at"),
  ]);
  if (!ws.data) redirect("/dashboard");

  return (
    <WorkspaceSettings
      me={user.id}
      myRole={space.role}
      workspace={{ ...ws.data, kind: ws.data.kind as WorkspaceKind }}
      members={(members.data ?? []).map((m) => ({ ...m, role: m.role as WorkspaceRole }))}
      invites={(invites.data ?? []).map((i) => ({ ...i, role: i.role as Exclude<WorkspaceRole, "owner"> }))}
    />
  );
}
