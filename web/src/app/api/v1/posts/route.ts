import type { NextRequest } from "next/server";
import { z } from "zod";
import { parseLinkedInUrl, suggestTitleFromUrl } from "@/lib/linkedin-url";
import { apiClient, bearerToken, fromDbError, json, unauthorized } from "@/server/api-v1";
import { logger } from "@/lib/logger";

const bodySchema = z.object({
  url: z.string().trim().min(1).max(2048),
  title: z.string().trim().max(200).optional().default(""),
  notes: z.string().trim().max(10000).optional().default(""),
  collectionId: z.uuid().nullable().optional().default(null),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
});

/** POST /api/v1/posts — save a post from the extension. 201 created, 200 if it was already saved. */
export async function POST(request: NextRequest) {
  const token = bearerToken(request);
  if (!token) return unauthorized();

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return json({ error: "validation", message: "Body must be JSON." }, 400);
  }
  const parsedBody = bodySchema.safeParse(raw);
  if (!parsedBody.success) {
    return json({ error: "validation", message: parsedBody.error.issues[0]?.message ?? "Invalid request." }, 400);
  }
  const body = parsedBody.data;
  const url = parseLinkedInUrl(body.url);
  if (!url.ok) return json({ error: "invalid_url", message: url.error }, 400);
  const title = body.title || suggestTitleFromUrl(url.value.url) || "Untitled LinkedIn post";

  const { data, error } = await apiClient().rpc("api_save_post", {
    p_token: token,
    p_url: url.value.url,
    p_canonical_key: url.value.canonicalKey,
    p_title: title,
    p_notes: body.notes,
    p_collection_id: body.collectionId ?? undefined,
    p_tag_names: body.tags,
  });
  if (error) return fromDbError(error, "save");
  const result = data as { id: string; duplicate: boolean };
  if (!result.duplicate) logger.info("api_v1.post_saved");
  return json(result, result.duplicate ? 200 : 201);
}
