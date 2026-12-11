// Web app origins this extension may talk to. The token is only ever sent to the
// origin that issued it (see background.js). These are the development origins; the store
// build replaces them with the production one: node extension/build.mjs --origin https://<app>
export const ALLOWED_ORIGINS = ["http://localhost:3000", "http://localhost:3100"];

// Where the "Connect" button sends you when the extension isn't connected yet.
export const DEFAULT_APP_ORIGIN = "http://localhost:3000";

export const TOKEN_RE = /^psk_[0-9a-f]{48}$/;
