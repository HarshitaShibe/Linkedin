// Browser-side wrappers: network failures become { ok: false } instead of crashing the page (see safe-action.ts).
import * as server from "@/server/actions/bulk";
import { safeAction } from "@/lib/safe-action";
export type { BulkOp, BulkUndo } from "@/server/actions/bulk";

export const bulkUpdatePosts = safeAction(server.bulkUpdatePosts);
export const undoBulkUpdate = safeAction(server.undoBulkUpdate);
