// Browser-side wrappers: network failures become { ok: false } instead of crashing the page (see safe-action.ts).
import * as server from "@/server/actions/posts";
import { safeAction } from "@/lib/safe-action";
export type { DuplicateInfo,UrlCheck } from "@/server/actions/posts";

export const checkPostUrl = safeAction(server.checkPostUrl);
export const createPost = safeAction(server.createPost);
export const updatePost = safeAction(server.updatePost);
export const setFavorite = safeAction(server.setFavorite);
export const setArchived = safeAction(server.setArchived);
export const movePost = safeAction(server.movePost);
export const setPostPosition = safeAction(server.setPostPosition);
export const deletePost = safeAction(server.deletePost);
export const markOpened = safeAction(server.markOpened);
export const setNotes = safeAction(server.setNotes);
export const refreshPostPreview = safeAction(server.refreshPostPreview);
export const backfillPreviews = safeAction(server.backfillPreviews);
