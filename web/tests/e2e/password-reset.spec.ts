import { expect, test } from "@playwright/test";

/**
 * Password reset through the real email: the local Supabase stack delivers
 * auth emails to Mailpit, whose HTTP API we read to get the reset link.
 */
const MAILPIT = process.env.MAILPIT_URL ?? "http://127.0.0.1:54324";
const run = Date.now().toString(36);

async function latestEmailTo(email: string): Promise<string> {
  for (let i = 0; i < 30; i++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`);
    const body = (await res.json()) as { messages: { ID: string }[] };
    if (body.messages?.length) {
      const msg = await (await fetch(`${MAILPIT}/api/v1/message/${body.messages[0].ID}`)).json();
      return (msg.HTML as string) || (msg.Text as string);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No email for ${email}`);
}

test("forgot password → email link → set new password → sign in with it", async ({ page }) => {
  const email = `e2e-reset-${run}@example.test`;
  const oldPassword = `Old-${run}-password!`;
  const newPassword = `New-${run}-password!`;

  // Create the account, then sign out.
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Reset Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(oldPassword);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);

  // Request a reset link. The response is the same whether or not the account exists.
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText("If an account exists for that email, a reset link is on its way.")).toBeVisible();

  // Follow the link from the email (same browser, so the PKCE verifier cookie matches).
  const html = await latestEmailTo(email);
  const link = html.match(/href="([^"]+)"/)?.[1]?.replace(/&amp;/g, "&");
  expect(link, "reset link in email").toBeTruthy();
  await page.goto(link!);
  await expect(page).toHaveURL(/\/reset-password/, { timeout: 60_000 });

  // Mismatched confirmation is rejected.
  await page.getByLabel("New password", { exact: true }).fill(newPassword);
  await page.getByLabel("Confirm new password").fill(newPassword + "x");
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByText("Passwords don't match.")).toBeVisible();

  await page.getByLabel("New password", { exact: true }).fill(newPassword);
  await page.getByLabel("Confirm new password").fill(newPassword);
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByText("Password updated")).toBeVisible();

  // Old password no longer works; new one does.
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(oldPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Incorrect email or password.")).toBeVisible();
  await page.getByLabel("Password").fill(newPassword);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });
});

test("unknown email gets the same neutral response", async ({ page }) => {
  await page.goto("/forgot-password");
  await page.getByLabel("Email").fill(`nobody-${run}@example.test`);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByText("If an account exists for that email, a reset link is on its way.")).toBeVisible();
});
