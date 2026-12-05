import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-redirect";
import { logger } from "@/lib/logger";

/** OAuth (Google), email confirmation and password-recovery links land here with a PKCE ?code=. */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));
  const providerError = searchParams.get("error_description") ?? searchParams.get("error");

  if (providerError) {
    logger.warn("auth.callback_provider_error", { providerError: providerError.slice(0, 200) });
    return NextResponse.redirect(`${origin}/auth/error?reason=provider`);
  }
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
    logger.warn("auth.callback_exchange_failed", { code: error.code, status: error.status });
  }
  return NextResponse.redirect(`${origin}/auth/error?reason=link`);
}
