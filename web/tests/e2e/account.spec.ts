import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

/** Optional fields in the Save form sit behind "More details". */
async function openMoreDetails(dialog: import("@playwright/test").Locator) {
  const more = dialog.getByRole("button", { name: /More details/ });
  if (await more.isVisible()) await more.click();
}


const run = Date.now().toString(36);

test("export library as CSV/JSON, then delete the account", async ({ page, browser }) => {
  const email = `e2e-account-${run}@example.test`;
  const password = `Acct-${run}-password!`;
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Export Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });

  // One post with a comma in the title and a formula-like note.
  await page.getByRole("button", { name: "Save post" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Save a post or link" });
  await dialog.getByLabel("Link", { exact: true }).fill("https://www.linkedin.com/feed/update/urn:li:activity:7999999999999999999/");
  await dialog.getByLabel("Title").fill("Hiring, the hard way");
  await openMoreDetails(dialog);
  await dialog.getByLabel(/^Notes/).fill("=1+1");
  await dialog.getByRole("button", { name: "Save post" }).click();
  await expect(page.getByText("Post saved")).toBeVisible();

  await page.goto("/settings");
  const [csv] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download CSV" }).click()]);
  expect(csv.suggestedFilename()).toMatch(/-export-\d{4}-\d{2}-\d{2}\.csv$/);
  const csvText = await readFile((await csv.path())!, "utf8");
  expect(csvText).toContain('"Hiring, the hard way"');
  expect(csvText).toContain("'=1+1");

  const [json] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: "Download JSON" }).click()]);
  const bundle = JSON.parse(await readFile((await json.path())!, "utf8"));
  expect(bundle.account.email).toBe(email);
  expect(bundle.posts).toHaveLength(1);
  expect(bundle.posts[0]).toMatchObject({ title: "Hiring, the hard way", notes: "=1+1" });

  // A second window stays signed in to the same account.
  const other = await (await browser.newContext()).newPage();
  await other.goto("/login");
  await other.getByLabel("Email").fill(email);
  await other.getByLabel("Password").fill(password);
  await other.getByRole("button", { name: "Sign in" }).click();
  await expect(other).toHaveURL(/\/dashboard/);

  // Delete: wrong phrase is rejected, correct phrase deletes and signs out.
  await page.getByRole("button", { name: "Delete account" }).click();
  const del = page.getByRole("dialog", { name: "Delete your account?" });
  await del.getByLabel(/to confirm/).fill("delete");
  await del.getByRole("button", { name: "Delete my account" }).click();
  await expect(del.getByText("Type DELETE to confirm.")).toBeVisible();
  await del.getByLabel(/to confirm/).fill("DELETE");
  await del.getByRole("button", { name: "Delete my account" }).click();
  await expect(page).toHaveURL(/\/\?account=deleted/);
  await expect(page.getByText("Your account and all of its data have been deleted.")).toBeVisible();

  // The other window's sign-in token is still valid, but its account is gone: it's signed out with a reason.
  await other.goto("/dashboard");
  await expect(other).toHaveURL(/\/login\?ended=1/);
  await expect(other.getByText("that account no longer exists")).toBeVisible();
  await other.goto("/dashboard");
  await expect(other).toHaveURL(/\/login\?next=/);

  // The account can no longer sign in.
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Incorrect email or password.")).toBeVisible();
});

test("export endpoint rejects signed-out requests", async ({ request }) => {
  const res = await request.get("/api/export?format=json");
  expect(res.status()).toBe(401);
});
