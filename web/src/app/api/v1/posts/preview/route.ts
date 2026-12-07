import type { NextRequest } from "next/server";
import { parseSaveUrl } from "@/lib/save-url";
import { PREVIEW_TYPE_LABEL, previewMeta } from "@/lib/link-preview";
import { getLinkPreview } from "@/server/link-metadata";
import { apiClient, bearerToken, fromDbError, json, unauthorized } from "@/server/api-v1";

/**
 * GET /api/v1/posts/preview?url=… — public metadata for the link the extension is about to
 * save (D-037): title, description, image, and type-specific facts (GitHub language and stars,
 * YouTube channel and duration, paper authors and venue). LinkedIn links get `preview: null`:
 * LinkedIn is never requested. 30 a minute per user; over that, `preview: null, limited: true`.
 */
export async function GET(request: NextRequest) {
  const token = bearerToken(request);
  if (!token) return unauthorized();
  const parsed = parseSaveUrl(request.nextUrl.searchParams.get("url") ?? "");
  if (!parsed.ok) return json({ error: "invalid_url", message: parsed.error }, 400);
  const link = parsed.value;

  // Check the token (and count the request) before anything else, cached or not.
  const { data: allowed, error } = await apiClient().rpc("api_consume_rate_limit", {
    p_token: token,
    p_action: "api.preview",
    p_limit: 30,
    p_window_seconds: 60,
  });
  if (error) return fromDbError(error, "preview");
  if (link.isLinkedIn) return json({ preview: null, label: PREVIEW_TYPE_LABEL.linkedin, meta: [] });
  if (!allowed) return json({ preview: null, label: null, meta: [], limited: true });

  const preview = await getLinkPreview(link.url, async () => true);
  if (!preview) return json({ preview: null, label: null, meta: [] });
  return json({ preview, label: PREVIEW_TYPE_LABEL[preview.type], meta: previewMeta(preview, link.host) });
}
