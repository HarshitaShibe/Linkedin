"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { logger } from "@/lib/logger";
import { getSessionUser } from "@/server/auth";

/** Create a personal API token. The plaintext is returned once and never stored. */
export async function createApiToken(name: string): Promise<ActionResult<{ token: string }>> {
  const user = await getSessionUser();
  if (!user) return fail("You're signed out. Sign in again.", { code: "unauthorized" });
  const parsed = z.string().trim().min(1).max(60).safeParse(name);
  if (!parsed.success) return fail("Give the token a name (max 60 characters).", { code: "validation" });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_api_token", { p_name: parsed.data });
  if (error || !data) {
    if (error?.message.includes("token limit")) return fail("You have 10 tokens already. Revoke one first.", { code: "validation" });
    if (error?.message.includes("rate limited")) return fail("Too many tokens created. Try again later.", { code: "rate_limited" });
    logger.error("tokens.create_failed", error, { userId: user.id });
    return fail("Could not create a token.", { code: "server" });
  }
  revalidatePath("/settings");
  return ok({ token: data });
}

export async function revokeApiToken(id: string): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return fail("You're signed out. Sign in again.", { code: "unauthorized" });
  if (!z.uuid().safeParse(id).success) return fail("Invalid token.", { code: "validation" });
  const supabase = await createClient();
  const { data, error } = await supabase.from("api_tokens").delete().eq("id", id).select("id").maybeSingle();
  if (error) {
    logger.error("tokens.revoke_failed", error, { userId: user.id });
    return fail("Could not revoke the token.", { code: "server" });
  }
  if (!data) return fail("Token not found.", { code: "not_found" });
  revalidatePath("/settings");
  return ok({ id }, "Token revoked — the extension using it is now disconnected");
}
