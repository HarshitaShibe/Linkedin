import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { createClient as createSupabaseClient, type PostgrestError } from "@supabase/supabase-js";
import type { Database } from "@/lib/types/database";
import { publicEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

/**
 * Token-authenticated API used by the browser extension.
 * The Supabase client here has NO session and NO service key: every call goes
 * to a SECURITY DEFINER function that resolves the bearer token to one user.
 */
export function apiClient() {
  return createSupabaseClient<Database>(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

const TOKEN_RE = /^psk_[0-9a-f]{48}$/;

export function bearerToken(request: NextRequest): string | null {
  const h = request.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(\S+)$/i.exec(h);
  return m && TOKEN_RE.test(m[1]) ? m[1] : null;
}

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export const unauthorized = () => json({ error: "invalid_token", message: "Reconnect the extension." }, 401);

/** Map database errors from the api_* functions to HTTP responses. */
export function fromDbError(error: PostgrestError, where: string) {
  if (error.code === "28000") return unauthorized();
  if (error.message?.includes("rate limited")) return json({ error: "rate_limited", message: "Too many saves. Wait a minute." }, 429);
  if (error.code === "23503") return json({ error: "invalid_collection", message: "That collection no longer exists." }, 400);
  if (error.code === "23514" || error.code === "22023" || error.code === "22001") {
    return json({ error: "validation", message: "Some fields are invalid or too long." }, 400);
  }
  logger.error(`api_v1.${where}_failed`, error);
  return json({ error: "server_error", message: "Something went wrong." }, 500);
}

/**
 * Rate-limit gate for expensive work done for a token (link resolution).
 * Unknown/revoked tokens and errors return false, so no network work is done for them.
 */
export function tokenRateGate(token: string, action: `api.${string}`, limit: number, windowSeconds: number) {
  return async () => {
    const { data, error } = await apiClient().rpc("api_consume_rate_limit", {
      p_token: token,
      p_action: action,
      p_limit: limit,
      p_window_seconds: windowSeconds,
    });
    return !error && data === true;
  };
}
