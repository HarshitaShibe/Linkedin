// Browser-side wrappers: network failures become { ok: false } instead of crashing the page (see safe-action.ts).
import * as server from "@/server/actions/tokens";
import { safeAction } from "@/lib/safe-action";

export const createApiToken = safeAction(server.createApiToken);
export const revokeApiToken = safeAction(server.revokeApiToken);
