// Browser-side wrappers: network failures become { ok: false } instead of crashing the page (see safe-action.ts).
import * as server from "@/server/actions/discussion";
import { safeAction } from "@/lib/safe-action";
export type { CommentRow } from "@/server/actions/discussion";

export const setPrivateNotes = safeAction(server.setPrivateNotes);
export const addComment = safeAction(server.addComment);
export const editComment = safeAction(server.editComment);
export const deleteComment = safeAction(server.deleteComment);
