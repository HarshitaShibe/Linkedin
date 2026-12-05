import type { NextRequest } from "next/server";
import { authorHandleFromUrl, parseLinkedInUrl, suggestTitleFromUrl } from "@/lib/linkedin-url";
import { apiClient, bearerToken, fromDbError, json, unauthorized } from "@/server/api-v1";

/** GET /api/v1/posts/lookup?url=… — validate a URL and report whether it's already saved. */
export async function GET(request: NextRequest) {
  const token = bearerToken(request);
  if (!token) return unauthorized();
  const parsed = parseLinkedInUrl(request.nextUrl.searchParams.get("url") ?? "");
  if (!parsed.ok) return json({ valid: false, message: parsed.error });
  const { data, error } = await apiClient().rpc("api_find_post", { p_token: token, p_canonical_key: parsed.value.canonicalKey });
  if (error) return fromDbError(error, "lookup");
  return json({
    valid: true,
    url: parsed.value.url,
    kind: parsed.value.kind,
    suggestedTitle: suggestTitleFromUrl(parsed.value.url),
    author: authorHandleFromUrl(parsed.value.url),
    duplicate: data ?? null,
  });
}
