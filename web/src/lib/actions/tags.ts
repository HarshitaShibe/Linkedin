// Browser-side wrappers: network failures become { ok: false } instead of crashing the page (see safe-action.ts).
import * as server from "@/server/actions/tags";
import { safeAction } from "@/lib/safe-action";
export type { CreatedTag } from "@/server/actions/tags";

export const createTag = safeAction(server.createTag);
export const updateTag = safeAction(server.updateTag);
export const deleteTag = safeAction(server.deleteTag);
