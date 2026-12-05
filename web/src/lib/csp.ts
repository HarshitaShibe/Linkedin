/**
 * Content-Security-Policy builder. Scripts are locked to a per-request nonce
 * ('strict-dynamic' lets Next's nonce'd bootstrap load its chunks). Styles allow
 * inline because React style attributes and the toast library need it; that's
 * low-risk compared to script injection.
 */
export function buildCsp({ nonce, supabaseUrl, isDev, https }: { nonce: string; supabaseUrl: string; isDev: boolean; https: boolean }): string {
  const supabase = new URL(supabaseUrl).origin;
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...(isDev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", "https:"],
    "font-src": ["'self'", "data:"],
    "connect-src": ["'self'", supabase, ...(isDev ? ["ws:", "http://localhost:*", "http://127.0.0.1:*"] : [])],
    "frame-src": ["'none'"],
    "frame-ancestors": ["'none'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
  };
  const parts = Object.entries(directives).map(([k, v]) => `${k} ${v.join(" ")}`);
  if (https) parts.push("upgrade-insecure-requests");
  return parts.join("; ");
}

export function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}
