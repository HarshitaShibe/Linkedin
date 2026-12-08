// Screenshots for the README (docs/images), taken from the local app with the demo library.
//
//   node scripts/seed-demo.mjs
//   npm run dev                      (in another terminal)
//   node scripts/readme-screenshots.mjs
//
// Local only: refuses to run against anything but localhost. Loads the unpacked extension
// into Edge (set SHOTS_CHANNEL=chromium for Playwright's Chromium).
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const here = path.dirname(fileURLToPath(import.meta.url));
const BASE = process.env.SHOTS_BASE_URL ?? "http://localhost:3000";
if (!["localhost", "127.0.0.1"].includes(new URL(BASE).hostname)) throw new Error("Screenshots are taken from a local app only.");
const OUT = path.resolve(here, "../../docs/images");
const EXTENSION_DIR = path.resolve(here, "../../extension");
const EXTENSION_ID = "hgmnbcinbnelkpfdpckjbmmckgcflgmh"; // fixed by the dev "key" in manifest.json
const EMAIL = "demo@postshelf.test";
const PASSWORD = "Demo-postshelf-2026!";

const env = Object.fromEntries(
  readFileSync(path.resolve(here, "../.env.test.local"), "utf8")
    .split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const admin = createClient(env.SUPABASE_TEST_URL, env.SUPABASE_TEST_SERVICE_KEY, { auth: { persistSession: false } });
const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
const demoId = users.users.find((u) => u.email === EMAIL)?.id;
if (!demoId) throw new Error("Run node scripts/seed-demo.mjs first.");
// The demo account's item whose link contains `urlPart`.
const postOf = async (urlPart) =>
  (await admin.from("saved_posts").select("id,workspace_id").eq("user_id", demoId).ilike("url", `%${urlPart}%`).limit(1).single()).data;
const idOf = async (urlPart) => (await postOf(urlPart)).id;

mkdirSync(OUT, { recursive: true });
const profile = mkdtempSync(path.join(os.tmpdir(), "ps-shots-"));
const context = await chromium.launchPersistentContext(profile, {
  channel: process.env.SHOTS_CHANNEL ?? "msedge",
  viewport: { width: 1280, height: 800 },
  deviceScaleFactor: 1.5,
  colorScheme: "light",
  args: [`--disable-extensions-except=${EXTENSION_DIR}`, `--load-extension=${EXTENSION_DIR}`],
});
// Hide the Next.js dev-tools badge; it isn't part of the app.
await context.addInitScript(() => {
  addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = "nextjs-portal { display: none !important; }";
    document.head.append(style);
  });
});
const page = context.pages()[0] ?? (await context.newPage());
page.setDefaultTimeout(30_000);
const settle = async (p = page) => {
  await p.waitForLoadState("networkidle").catch(() => {});
  await p.waitForTimeout(700);
};
const shot = async (name, p = page, opts = {}) => {
  await settle(p);
  await p.screenshot({ path: path.join(OUT, `${name}.png`), ...opts });
  console.log(`docs/images/${name}.png`);
};

try {
  // Signed out.
  await page.goto(BASE);
  await shot("landing");

  await page.goto(`${BASE}/login`);
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/dashboard/);

  // Let older items fetch their previews (the Library fills them in the background), then reload.
  await page.goto(`${BASE}/posts`);
  await settle();
  await page.waitForTimeout(8000);

  await page.goto(`${BASE}/dashboard`);
  await shot("overview");

  await page.goto(`${BASE}/posts`);
  await shot("library");

  await page.goto(`${BASE}/posts/${await idOf("github.com/microsoft")}`);
  await shot("item-github");

  await page.goto(`${BASE}/posts/${await idOf("youtube.com")}`);
  await shot("item-youtube");

  await page.goto(`${BASE}/posts?q=${encodeURIComponent('in:"AI & ML" tag:llm')}`);
  await shot("search");

  await page.goto(`${BASE}/inbox`);
  await shot("inbox");

  await page.goto(`${BASE}/collections`);
  await shot("collections");

  // The shared workspace: team notes and a discussion.
  const teamPost = await postOf("7390000000000000100");
  await context.addCookies([{ name: "ps_workspace", value: teamPost.workspace_id, url: BASE }]);
  await page.setViewportSize({ width: 1280, height: 1330 });
  await page.goto(`${BASE}/posts/${teamPost.id}`);
  await shot("workspace-discussion");
  await page.setViewportSize({ width: 1280, height: 800 });
  await context.clearCookies({ name: "ps_workspace" });

  // Dark theme.
  await page.evaluate(() => localStorage.setItem("theme", "dark"));
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`${BASE}/posts`);
  await shot("library-dark");
  await page.evaluate(() => localStorage.setItem("theme", "system"));
  await page.emulateMedia({ colorScheme: "light" });

  // Phone.
  const phone = await context.newPage();
  await phone.setViewportSize({ width: 390, height: 844 });
  await phone.goto(`${BASE}/dashboard`);
  await shot("mobile", phone);
  await phone.close();

  // The extension: connect, then the popup as the toolbar or right-click opens it.
  await page.goto(`${BASE}/extension/connect?ext=${EXTENSION_ID}`);
  await page.getByRole("button", { name: "Connect extension" }).click();
  await page.getByRole("heading", { name: "Extension connected" }).waitFor();
  const popup = await context.newPage();
  await popup.setViewportSize({ width: 360, height: 600 });
  const open = (url) => popup.goto(`chrome-extension://${EXTENSION_ID}/src/popup.html?url=${encodeURIComponent(url)}`);

  await open("https://www.linkedin.com/posts/janedoe_cold-email-templates-that-work-activity-7444444444444444444-AbCd");
  await popup.getByLabel("Collection", { exact: true }).selectOption({ label: "Career" });
  const tags = popup.getByLabel("Tags", { exact: true });
  await tags.fill("outreach, sales,");
  await shot("extension-linkedin", popup);

  await open("https://github.com/vercel/next.js");
  await popup.getByText("JavaScript").first().waitFor({ timeout: 20_000 }).catch(() => {});
  await shot("extension-github", popup);

  await open("https://www.linkedin.com/posts/janedoe_cold-email-templates-that-work-activity-7444444444444444444-AbCd");
  await popup.getByLabel("Collection", { exact: true }).selectOption({ label: "Career" });
  await popup.getByRole("button", { name: "Save to Postshelf" }).click();
  await popup.getByRole("heading", { name: "Saved to Postshelf" }).waitFor();
  await popup.waitForTimeout(600);
  await shot("extension-saved", popup);

  // Disconnect again, so the demo account has no token left behind.
  await page.goto(`${BASE}/settings`);
  const revoke = page.getByRole("button", { name: /Revoke|Disconnect/ }).first();
  if (await revoke.isVisible().catch(() => false)) {
    await revoke.click();
    const confirm = page.getByRole("dialog").getByRole("button", { name: /Revoke|Disconnect/ });
    if (await confirm.isVisible().catch(() => false)) await confirm.click();
  }
} finally {
  await context.close();
  rmSync(profile, { recursive: true, force: true });
}
