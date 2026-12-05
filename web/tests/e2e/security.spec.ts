import { expect, test } from "@playwright/test";

const run = Date.now().toString(36);

test("pages send a nonce CSP + security headers and nothing is blocked by it", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy|Refused to (load|execute|apply|connect)/i.test(m.text())) violations.push(m.text());
  });

  const res = await page.goto("/");
  const h = res!.headers();
  expect(h["content-security-policy"]).toMatch(/script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'/);
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["x-powered-by"]).toBeUndefined();

  // Nonces differ per request.
  const again = await page.request.get("/");
  expect(again.headers()["content-security-policy"]).not.toBe(h["content-security-policy"]);

  // next-themes' inline script ran (it sets a theme class on <html>).
  await expect(page.locator("html")).toHaveClass(/\b(light|dark)\b/);

  // Walk through the authenticated app.
  await page.goto("/signup");
  await page.getByLabel("Name").fill("CSP");
  await page.getByLabel("Email").fill(`e2e-csp-${run}@example.test`);
  await page.getByLabel("Password").fill(`Csp-${run}-password!`);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });
  for (const path of ["/posts", "/collections", "/tags", "/settings"]) {
    await page.goto(path);
    await expect(page.getByRole("main")).toBeVisible();
  }
  // Client-side interactivity works (React hydrated under the CSP).
  await page.getByRole("radio", { name: "Dark theme" }).first().click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);

  expect(violations).toEqual([]);
});
