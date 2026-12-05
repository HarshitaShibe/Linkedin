import { z } from "zod";

export const WORKSPACE_KINDS = ["research", "project", "team"] as const;
export type WorkspaceKind = (typeof WORKSPACE_KINDS)[number];
export const WORKSPACE_ROLES = ["owner", "admin", "editor", "viewer"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];
export type InviteRole = Exclude<WorkspaceRole, "owner">;

export const KIND_LABEL: Record<WorkspaceKind, string> = { research: "Research", project: "Project", team: "Team" };

export const ROLE_LABEL: Record<WorkspaceRole, string> = { owner: "Owner", admin: "Admin", editor: "Editor", viewer: "Viewer" };

export const ROLE_HELP: Record<WorkspaceRole, string> = {
  owner: "Everything, including deleting the workspace",
  admin: "Edit content, rename, invite and remove editors and viewers",
  editor: "Add, edit and delete posts, collections and tags",
  viewer: "View only",
};

/** Roles `actor` may give when inviting or changing someone's role (mirrors the database rules). */
export function assignableRoles(actor: WorkspaceRole): InviteRole[] {
  if (actor === "owner") return ["admin", "editor", "viewer"];
  if (actor === "admin") return ["editor", "viewer"];
  return [];
}

/** Whether `actor` may change or remove a member who has `target` role (not themselves). */
export function canManageMember(actor: WorkspaceRole, target: WorkspaceRole): boolean {
  if (target === "owner") return false;
  if (actor === "owner") return true;
  return actor === "admin" && (target === "editor" || target === "viewer");
}

export const workspaceInputSchema = z.object({
  name: z.string().trim().min(1, "Give the workspace a name.").max(60, "Keep it under 60 characters."),
  kind: z.enum(WORKSPACE_KINDS),
  description: z
    .string()
    .trim()
    .max(500, "Keep it under 500 characters.")
    .transform((v) => v || null)
    .nullable()
    .optional(),
});
export type WorkspaceInput = z.input<typeof workspaceInputSchema>;
