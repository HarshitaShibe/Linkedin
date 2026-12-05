// Browser-side wrappers: network failures become { ok: false } instead of crashing the page (see safe-action.ts).
import * as server from "@/server/actions/collections";
import { safeAction } from "@/lib/safe-action";

export const createCollection = safeAction(server.createCollection);
export const updateCollection = safeAction(server.updateCollection);
export const deleteCollection = safeAction(server.deleteCollection);
export const setCollectionPinned = safeAction(server.setCollectionPinned);
