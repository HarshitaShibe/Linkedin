import "server-only";
import { createClient } from "@/lib/supabase/server";
import { logger } from "@/lib/logger";
import { parseSharedCollection, SHARE_TOKEN_RE, type SharedCollection } from "@/lib/shared-collection";

export interface ShareState {
  token: string | null;
  invites: { id: string; email: string; created_at: string }[];
  members: { user_id: string; email: string; created_at: string }[];
}

/** The owner's sharing settings for one collection (RLS: owner only). */
export async function getShareState(collectionId: string): Promise<ShareState> {
  const supabase = await createClient();
  const [link, invites, members] = await Promise.all([
    supabase.from("collection_share_links").select("token").eq("collection_id", collectionId).maybeSingle(),
    supabase.from("collection_invites").select("id,email,created_at").eq("collection_id", collectionId).order("created_at"),
    supabase.from("collection_members").select("user_id,email,created_at").eq("collection_id", collectionId).order("created_at"),
  ]);
  for (const r of [link, invites, members]) if (r.error) logger.error("sharing.state_failed", r.error);
  return { token: link.data?.token ?? null, invites: invites.data ?? [], members: members.data ?? [] };
}

export async function listSharedWithMe() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("list_shared_with_me");
  if (error) logger.error("sharing.list_failed", error);
  return data ?? [];
}

export async function listMyInvites() {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_collection_invites");
  if (error) logger.error("sharing.invites_failed", error);
  return data ?? [];
}

/** A collection shared with the signed-in user. Null when there is no access. */
export async function getSharedCollection(collectionId: string): Promise<SharedCollection | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_shared_collection", { p_collection_id: collectionId });
  if (error) logger.error("sharing.get_failed", error);
  return parseSharedCollection(data);
}

/** A collection by its secret link (works signed out). Null when the link is off or wrong. */
export async function getPublicCollection(token: string): Promise<SharedCollection | null> {
  if (!SHARE_TOKEN_RE.test(token)) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_public_collection", { p_token: token });
  if (error) logger.error("sharing.public_get_failed", error);
  return parseSharedCollection(data);
}
