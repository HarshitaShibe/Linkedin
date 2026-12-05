// Browser-side wrappers: network failures become { ok: false } instead of crashing the page (see safe-action.ts).
import * as server from "@/server/actions/workspaces";
import { safeAction } from "@/lib/safe-action";

export const switchSpace = safeAction(server.switchSpace);
export const createWorkspace = safeAction(server.createWorkspace);
export const updateWorkspace = safeAction(server.updateWorkspace);
export const deleteWorkspace = safeAction(server.deleteWorkspace);
export const inviteToWorkspace = safeAction(server.inviteToWorkspace);
export const cancelWorkspaceInvite = safeAction(server.cancelWorkspaceInvite);
export const setMemberRole = safeAction(server.setMemberRole);
export const removeWorkspaceMember = safeAction(server.removeWorkspaceMember);
export const leaveWorkspace = safeAction(server.leaveWorkspace);
export const respondToWorkspaceInvite = safeAction(server.respondToWorkspaceInvite);
