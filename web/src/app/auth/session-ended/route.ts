import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logger } from "@/lib/logger";

/**
 * Reached when a signed-in token belongs to an account that no longer exists.
 * Signs out only after the auth server confirms that, so a link here can't sign
 * anyone out of a live account.
 */
export async function GET(request: NextRequest) {
  const { origin } = request.nextUrl;
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (data.user) return NextResponse.redirect(`${origin}/dashboard`);
  // A 4xx (user or session not found, bad token) or no session means it's gone; anything else means we can't tell.
  const gone = !error || error.name === "AuthSessionMissingError" || (error.status !== undefined && error.status >= 400 && error.status < 500);
  if (!gone) {
    logger.warn("auth.session_check_failed", { code: error.code, status: error.status });
    return NextResponse.redirect(`${origin}/auth/error?reason=session`);
  }
  await supabase.auth.signOut({ scope: "local" });
  return NextResponse.redirect(`${origin}/login?ended=1`);
}
