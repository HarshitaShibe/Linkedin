import type { NextRequest } from "next/server";
import { z } from "zod";
import { intakeLink } from "@/server/link-intake";
import { apiClient, bearerToken, fromDbError, json, tokenRateGate, unauthorized } from "@/server/api-v1";
import { logger } from "@/lib/logger";

const bodySchema = z.object({
  url: z.string().trim().min(1).max(2048),
  originalUrl: z.string().trim().max(2048).nullable().optional().default(null),
  title: z.string().trim().max(200).optional().default(""),
  notes: z.string().trim().max(10000).optional().default(""),
  collectionId: z.uuid().nullable().optional().default(null),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
});

/**
 * POST /api/v1/posts — save a link from the extension. 201 created, 200 if it was already saved.
 * `url` may still be a short link (its resolution is retried); `originalUrl` is the short link a
 * resolved `url` came from.
 */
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
  const intake = await intakeLink(body.url, {
    originalUrl: body.originalUrl,
    allowResolve: tokenRateGate(token, "api.resolve", 30, 60),
  });
  if (!intake.ok) return json({ error: "invalid_url", message: intake.error }, 400);
  const link = intake.value;
  const title = body.title || link.suggestedTitle || link.host;

  const { data, error } = await apiClient().rpc("api_save_post", {
    p_token: token,
    p_url: link.url,
    p_original_url: link.originalUrl ?? undefined,
    p_canonical_key: link.canonicalKey,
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
