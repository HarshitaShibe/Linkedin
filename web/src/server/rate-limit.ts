import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import { logger } from "@/lib/logger";

export const RATE_LIMITS = {
  "post.create": { limit: 60, windowSeconds: 60 },
  "post.write": { limit: 240, windowSeconds: 60 },
  "collection.write": { limit: 60, windowSeconds: 60 },
  "tag.write": { limit: 120, windowSeconds: 60 },
  "comment.write": { limit: 30, windowSeconds: 60 },
  "link.resolve": { limit: 30, windowSeconds: 60 },
  "link.preview": { limit: 30, windowSeconds: 60 },
  export: { limit: 10, windowSeconds: 600 },
  "account.delete": { limit: 5, windowSeconds: 600 },
} as const;

export type RateLimitAction = keyof typeof RATE_LIMITS;

/**
 * Consume one unit of the caller's quota for an action. Backed by Postgres so it
 * holds across serverless instances. Fails open on infrastructure errors (logged),
 * because RLS — not the rate limiter — is the security boundary.
 */
export async function consumeRateLimit(supabase: SupabaseClient<Database>, action: RateLimitAction): Promise<boolean> {
  const { limit, windowSeconds } = RATE_LIMITS[action];
  const { data, error } = await supabase.rpc("consume_rate_limit", {
    p_action: action,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    logger.error("rate_limit.rpc_failed", error, { action });
    return true;
  }
  return data === true;
}
