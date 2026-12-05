import type { ActionResult } from "./action-result";

export const OFFLINE_ERROR = "You're offline, so nothing was changed. Try again when you're back online.";
export const NETWORK_ERROR = "Couldn't reach Postshelf, so nothing was changed. Check your connection and try again.";

/** Next.js control-flow errors (redirect, notFound) must keep propagating. */
function isFrameworkError(e: unknown): boolean {
  const digest = (e as { digest?: unknown } | null)?.digest;
  return typeof digest === "string" && digest.startsWith("NEXT_");
}

/**
 * Wrap a server action for calling from the browser. A server action throws on
 * the client when the request itself fails (offline, server unreachable, an
 * expired deployment). Unhandled, that throw lands in the route's error
 * boundary and replaces the whole page. Wrapped, it becomes an ordinary
 * `{ ok: false }` result that callers already show as a toast.
 */
export function safeAction<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
  return async (...args: A): Promise<R | ActionResult<never>> => {
    try {
      return await fn(...args);
    } catch (e) {
      if (isFrameworkError(e)) throw e;
      const offline = typeof navigator !== "undefined" && navigator.onLine === false;
      return { ok: false, error: offline ? OFFLINE_ERROR : NETWORK_ERROR, code: "server" };
    }
  };
}
