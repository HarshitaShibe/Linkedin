export type FieldErrors = Partial<Record<string, string>>;

export type ActionResult<T = undefined> =
  | { ok: true; data: T; message?: string }
  | { ok: false; error: string; fieldErrors?: FieldErrors; code?: ActionErrorCode; meta?: Record<string, string> };

export type ActionErrorCode = "unauthorized" | "validation" | "duplicate" | "not_found" | "rate_limited" | "server";

export function ok<T>(data: T, message?: string): ActionResult<T> {
  return { ok: true, data, message };
}

export function fail(
  error: string,
  opts: { code?: ActionErrorCode; fieldErrors?: FieldErrors; meta?: Record<string, string> } = {},
): ActionResult<never> {
  return { ok: false, error, ...opts };
}

/** Flatten zod issues into { field: firstMessage }. */
export function zodFieldErrors(issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "form");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
