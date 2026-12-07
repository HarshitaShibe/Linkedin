import type { NextRequest } from "next/server";
import { z } from "zod";
import { COLORS } from "@/lib/validation";
import { apiClient, bearerToken, fromDbError, json, unauthorized } from "@/server/api-v1";

const bodySchema = z.object({
  name: z.string().trim().min(1, "Name the collection.").max(60, "Use 60 characters or fewer."),
  color: z.enum(COLORS).optional().default("slate"),
});

/**
 * POST /api/v1/collections: create a collection in the personal library from the extension.
 * 201 created; 200 with `existing: true` if one with that name already exists (so it's never duplicated).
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
  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return json({ error: "validation", message: parsed.error.issues[0]?.message ?? "Invalid request." }, 400);

  const { data, error } = await apiClient().rpc("api_create_collection", { p_token: token, p_name: parsed.data.name, p_color: parsed.data.color });
  if (error) {
    if (error.message?.includes("rate limited")) return json({ error: "rate_limited", message: "Too many new collections. Wait a minute." }, 429);
    return fromDbError(error, "collection_create");
  }
  const result = data as { id: string; name: string; color: string; icon: string | null; existing: boolean };
  return json(result, result.existing ? 200 : 201);
}
