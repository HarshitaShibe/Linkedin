// Tiny client for the web app's /api/v1. Throws ApiError with a user-facing message.
export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function api(session, path, init = {}) {
  let res;
  try {
    res = await fetch(`${session.apiBase}/api/v1${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${session.token}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    });
  } catch {
    throw new ApiError(0, "network", `Can't reach ${new URL(session.apiBase).host}. Check your connection.`);
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON */
  }
  if (!res.ok) throw new ApiError(res.status, body?.error ?? "error", body?.message ?? `Request failed (${res.status}).`);
  return { status: res.status, body };
}
