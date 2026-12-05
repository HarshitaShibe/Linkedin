import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { Database } from "@/lib/types/database";
import { publicEnv } from "@/lib/env";
import { buildCsp, generateNonce } from "@/lib/csp";

const AUTH_PAGES = ["/login", "/signup", "/forgot-password"];
// /s/<token>: read-only shared collections, open to anyone with the link.
const PUBLIC_PREFIXES = ["/auth/", "/privacy", "/terms", "/s/"];

function isPublicPath(pathname: string) {
  return pathname === "/" || AUTH_PAGES.includes(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
}

/**
 * Refreshes the Supabase session on every request and gates app routes.
 * This is a UX redirect only; authorization is enforced by server code + RLS.
 */
export async function updateSession(request: NextRequest) {
  // Per-request CSP nonce. Next reads it from the request's CSP header and applies it to its own scripts.
  const nonce = generateNonce();
  const csp = buildCsp({
    nonce,
    supabaseUrl: publicEnv.supabaseUrl,
    isDev: process.env.NODE_ENV === "development",
    https: publicEnv.siteUrl.startsWith("https://"),
  });
  request.headers.set("x-nonce", nonce);
  request.headers.set("Content-Security-Policy", csp);
  const next = () => {
    const r = NextResponse.next({ request: { headers: request.headers } });
    r.headers.set("Content-Security-Policy", csp);
    return r;
  };

  let response = next();

  const supabase = createServerClient<Database>(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = next();
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
      },
    },
  });

  // Do not run code between createServerClient and getClaims().
  const { data } = await supabase.auth.getClaims();
  const isSignedIn = Boolean(data?.claims?.sub);
  const { pathname, search } = request.nextUrl;

  const redirectWithCookies = (url: URL) => {
    const r = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => r.cookies.set(c));
    r.headers.set("Cache-Control", "private, no-store");
    return r;
  };

  if (!isSignedIn && !isPublicPath(pathname) && !pathname.startsWith("/api/")) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", pathname + search);
    return redirectWithCookies(url);
  }

  if (isSignedIn && (AUTH_PAGES.includes(pathname) || pathname === "/")) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return redirectWithCookies(url);
  }

  return response;
}
