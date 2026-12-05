import { expect, test, type Browser, type Page } from "@playwright/test";

/** Optional fields in the Save form sit behind "More details". */
async function openMoreDetails(dialog: import("@playwright/test").Locator) {
  const more = dialog.getByRole("button", { name: /More details/ });
  if (await more.isVisible()) await more.click();
}


/**
 * Sharing a collection: a public read-only link (opened signed out) and an
 * email invitation accepted by a second account.
 */
const run = Date.now().toString(36);
const password = `E2e-${run}-password!`;

async function signUp(browser: Browser, name: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const email = `e2e-share-${name.toLowerCase()}-${run}@example.test`;
  await page.goto("/signup");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });
  return { page, email };
}

async function savePost(page: Page, url: string, title: string, notes?: string) {
  await page.getByRole("button", { name: "Add post" }).click();
  const dialog = page.getByRole("dialog", { name: "Save a post or link" });
  await dialog.getByLabel("Link", { exact: true }).fill(url);
  await expect(dialog.locator("#post-url-status")).not.toContainText(/already|valid/i);
  await dialog.getByLabel("Title").fill(title);
  if (notes) await openMoreDetails(dialog);
  if (notes) await dialog.getByLabel(/^Notes/).fill(notes);
  await dialog.getByRole("button", { name: "Save post" }).click();
  await expect(page.getByText("Post saved")).toBeVisible();
  await expect(dialog).toBeHidden();
}

test("share a collection by link and by invitation", async ({ browser }) => {
  test.setTimeout(180_000);
  const owner = await signUp(browser, "Grace");
  const viewer = await signUp(browser, "Linus");
  const page = owner.page;

  await page.getByRole("button", { name: "New collection", exact: true }).click();
  const create = page.getByRole("dialog", { name: "New collection" });
  await create.getByLabel("Name").fill("Reading list");
  await create.getByRole("button", { name: "Create collection" }).click();
  await expect(page).toHaveURL(/\/collections\/[0-9a-f-]{36}/);
  await savePost(page, `https://example.com/essay-${run}`, "A great essay", "my private thoughts");

  // Turn on the link.
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const share = page.getByRole("dialog", { name: "Share “Reading list”" });
  await expect(share.getByText("Your private notes and archived posts are never shared.")).toBeVisible();
  await share.getByRole("switch", { name: "Share with anyone who has the link" }).click();
  const linkInput = share.getByRole("textbox", { name: "Share link" });
  await expect(linkInput).toHaveValue(/\/s\/[A-Za-z0-9_-]{32}$/);
  const link = await linkInput.inputValue();

  // Invite the second account.
  await share.getByLabel("Email address").fill(viewer.email.toUpperCase());
  await share.getByRole("button", { name: "Invite" }).click();
  await expect(share.getByRole("list", { name: "People with access" })).toContainText(viewer.email);

  // Signed out: the link shows the collection, without notes.
  const anon = await (await browser.newContext()).newPage();
  await anon.goto(link);
  await expect(anon.getByRole("heading", { name: "Reading list" })).toBeVisible();
  await expect(anon.getByText("Shared by Grace")).toBeVisible();
  await expect(anon.getByRole("heading", { name: "A great essay" })).toBeVisible();
  await expect(anon.getByText("my private thoughts")).toHaveCount(0);
  await expect(anon.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

  // The invitee accepts and can view, read-only.
  const v = viewer.page;
  await v.getByRole("link", { name: "Shared with you" }).click();
  await expect(v.getByText("invited you to view")).toBeVisible();
  await v.getByRole("button", { name: "Accept invitation to Reading list" }).click();
  await expect(v).toHaveURL(/\/shared\/[0-9a-f-]{36}/);
  await expect(v.getByRole("heading", { name: "A great essay" })).toBeVisible();
  await expect(v.getByText("my private thoughts")).toHaveCount(0);
  await expect(v.getByRole("button", { name: "Add post" })).toHaveCount(0);

  // The owner turns the link off: it stops working.
  await share.getByRole("switch", { name: "Share with anyone who has the link" }).click();
  await expect(linkInput).toBeHidden();
  await anon.reload();
  await expect(anon.getByRole("heading", { name: "This link doesn't work" })).toBeVisible();

  // The owner removes the viewer: access is gone.
  await page.reload();
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: `Remove ${viewer.email}` }).click();
  await expect(page.getByText("Access removed")).toBeVisible();
  await v.reload();
  await expect(v.getByText("This page doesn't exist")).toBeVisible();
});
