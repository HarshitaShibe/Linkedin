import type { NextRequest } from "next/server";
import { apiClient, bearerToken, fromDbError, json, unauthorized } from "@/server/api-v1";

/** GET /api/v1/me — who the token belongs to, plus collections and tags for the extension's pickers. */
export async function GET(request: NextRequest) {
  const token = bearerToken(request);
  if (!token) return unauthorized();
  const { data, error } = await apiClient().rpc("api_library", { p_token: token });
  if (error) return fromDbError(error, "me");
  return json(data);
}
