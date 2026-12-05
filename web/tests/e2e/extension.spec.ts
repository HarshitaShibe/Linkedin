import { test as base, expect, chromium, type BrowserContext } from "@playwright/test";
import path from "node:path";
import os from "node:os";
import { mkdtempSync, rmSync } from "node:fs";

/**
 * Loads the real unpacked extension (../extension) into Chromium and drives:
 * connect from the web app → save from the popup → duplicate detection → revoke.
 */
const EXTENSION_DIR = path.resolve(__dirname, "../../../extension");
const EXTENSION_ID = "hgmnbcinbnelkpfdpckjbmmckgcflgmh"; // fixed by the "key" in manifest.json
const run = Date.now().toString(36);

const test = base.extend<{ context: BrowserContext }>({
  context: async ({}, provide) => {
    const userDataDir = mkdtempSync(path.join(os.tmpdir(), "pw-ext-"));
    const context = await chromium.launchPersistentContext(userDataDir, {
      // Playwright's bundled Chromium by default; set E2E_EXTENSION_CHANNEL=msedge to use the system Edge
      // (needed on Windows builds where the bundled Chromium can't start).
      channel: process.env.E2E_EXTENSION_CHANNEL ?? "chromium",
      args: [`--disable-extensions-except=${EXTENSION_DIR}`, `--load-extension=${EXTENSION_DIR}`],
    });
    await provide(context);
    await context.close();
    rmSync(userDataDir, { recursive: true, force: true });
  },
});

test("connect, save a post from the popup, detect duplicates, revoke", async ({ context, baseURL }) => {
  // Service worker is up and the ID matches the manifest key.
  const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  expect(new URL(sw.url()).host).toBe(EXTENSION_ID);

  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(`${baseURL}/signup`);
  await page.getByLabel("Name").fill("Ext Tester");
  await page.getByLabel("Email").fill(`e2e-ext-${run}@example.test`);
  await page.getByLabel("Password").fill(`Ext-${run}-password!`);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });

  // A collection to pick in the popup.
  await page.getByRole("button", { name: "New collection", exact: true }).click();
  await page.getByRole("dialog", { name: "New collection" }).getByLabel("Name").fill("From extension");
  await page.getByRole("dialog", { name: "New collection" }).getByRole("button", { name: "Create collection" }).click();
  await expect(page).toHaveURL(/\/collections\//);

  // Popup before connecting shows the connect view.
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${EXTENSION_ID}/src/popup.html`);
  await expect(popup.getByRole("heading", { name: "Connect your library" })).toBeVisible();

  // Unknown extension IDs are refused by the web app.
  await page.goto(`${baseURL}/extension/connect?ext=${"a".repeat(32)}`);
  await expect(page.getByRole("heading", { name: "Unknown extension" })).toBeVisible();

  // Connect.
  await page.goto(`${baseURL}/extension/connect?ext=${EXTENSION_ID}`);
  await page.getByRole("button", { name: "Connect extension" }).click();
  await expect(page.getByRole("heading", { name: "Extension connected" })).toBeVisible();

  // Save via the popup (opened the way the context menu opens it).
  const postUrl = "https://www.linkedin.com/posts/janedoe_cold-email-templates-that-work-activity-7444444444444444444-AbCd";
  await popup.goto(`chrome-extension://${EXTENSION_ID}/src/popup.html?url=${encodeURIComponent(postUrl)}&window=1`);
  await expect(popup.getByLabel("Title")).toHaveValue("Cold email templates that work");
  await popup.getByLabel("Collection").selectOption({ label: "From extension" });
  await popup.getByLabel(/^Tags/).fill("sales, #outreach");
  await popup.getByLabel(/^Notes/).fill("Saved from the extension");
  await popup.setViewportSize({ width: 360, height: 520 });
  await popup.screenshot({ path: test.info().outputPath("popup-form.png") });
  await popup.getByRole("button", { name: "Save post" }).click();
  await expect(popup.getByRole("heading", { name: "Saved to your library" })).toBeVisible();

  // Same post via the feed URL form → duplicate.
  await popup.goto(`chrome-extension://${EXTENSION_ID}/src/popup.html?url=${encodeURIComponent("https://www.linkedin.com/feed/update/urn:li:activity:7444444444444444444/")}`);
  await expect(popup.getByRole("heading", { name: "Already saved" })).toBeVisible();
  await expect(popup.getByText("Cold email templates that work")).toBeVisible();

  // Non-post URLs are explained.
  await popup.goto(`chrome-extension://${EXTENSION_ID}/src/popup.html?url=${encodeURIComponent("https://www.linkedin.com/in/someone/")}`);
  await expect(popup.getByRole("heading", { name: "Not a LinkedIn post" })).toBeVisible();

  // The post is in the web library with its tags and collection.
  await page.goto(`${baseURL}/posts`);
  const card = page.getByRole("article").filter({ hasText: "Cold email templates that work" });
  await expect(card).toBeVisible();
  await expect(card.getByText("#sales")).toBeVisible();
  await expect(card.getByText("#outreach")).toBeVisible();
  await expect(card.getByText("From extension")).toBeVisible();

  // Revoke the token in Settings → the popup asks to reconnect.
  await page.goto(`${baseURL}/settings`);
  await page.getByRole("button", { name: "Revoke Chrome extension" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Revoke token" }).click();
  await expect(page.getByText(/Token revoked/)).toBeVisible();
  await popup.goto(`chrome-extension://${EXTENSION_ID}/src/popup.html?url=${encodeURIComponent(postUrl)}`);
  await expect(popup.getByRole("heading", { name: "Connect your library" })).toBeVisible();
});
