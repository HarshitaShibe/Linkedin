// Web app origins this extension may talk to. The token is only ever sent to the
// origin that issued it (see background.js). Add your production domain here AND
// to "host_permissions" + "externally_connectable" in manifest.json before publishing.
export const ALLOWED_ORIGINS = ["http://localhost:3000", "http://localhost:3100"];

// Where the "Connect" button sends you when the extension isn't connected yet.
export const DEFAULT_APP_ORIGIN = "http://localhost:3000";

export const TOKEN_RE = /^psk_[0-9a-f]{48}$/;
