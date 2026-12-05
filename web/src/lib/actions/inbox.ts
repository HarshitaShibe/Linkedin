// Browser-side wrappers: network failures become { ok: false } instead of crashing the page (see safe-action.ts).
import * as server from "@/server/actions/inbox";
import { safeAction } from "@/lib/safe-action";
export type { InboxSnapshot } from "@/server/actions/inbox";

export const fileInboxPost = safeAction(server.fileInboxPost);
export const restoreInboxPost = safeAction(server.restoreInboxPost);
export const markInboxDone = safeAction(server.markInboxDone);
