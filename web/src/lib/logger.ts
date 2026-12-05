/**
 * Minimal structured logger. Emits one JSON line per event so Vercel / any log
 * drain can index fields. Never log secrets, tokens, notes or URLs of posts.
 */
type Level = "debug" | "info" | "warn" | "error";
type Fields = Record<string, unknown>;

function serializeError(err: unknown): Fields {
  if (err instanceof Error) return { errorName: err.name, errorMessage: err.message };
  if (err && typeof err === "object") {
    const e = err as { code?: unknown; message?: unknown };
    return { errorCode: e.code, errorMessage: e.message };
  }
  return { errorMessage: String(err) };
}

function emit(level: Level, msg: string, fields?: Fields) {
  if (level === "debug" && process.env.NODE_ENV === "production") return;
  if (process.env.NODE_ENV === "test" && !process.env.LOG_IN_TESTS) return;
  const line = JSON.stringify({ ts: new Date().toISOString(), level, msg, ...fields });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  debug: (msg: string, fields?: Fields) => emit("debug", msg, fields),
  info: (msg: string, fields?: Fields) => emit("info", msg, fields),
  warn: (msg: string, fields?: Fields) => emit("warn", msg, fields),
  error: (msg: string, err?: unknown, fields?: Fields) => emit("error", msg, { ...fields, ...serializeError(err) }),
};
