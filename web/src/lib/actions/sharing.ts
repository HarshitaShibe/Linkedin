// Browser-side wrappers: network failures become { ok: false } instead of crashing the page (see safe-action.ts).
import * as server from "@/server/actions/sharing";
import { safeAction } from "@/lib/safe-action";

export const loadShareState = safeAction(server.loadShareState);
export const setShareLink = safeAction(server.setShareLink);
export const inviteToCollection = safeAction(server.inviteToCollection);
export const cancelInvite = safeAction(server.cancelInvite);
export const removeMember = safeAction(server.removeMember);
export const respondToInvite = safeAction(server.respondToInvite);
export const leaveCollection = safeAction(server.leaveCollection);
