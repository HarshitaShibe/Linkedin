import { expect, test, type Page } from "@playwright/test";

/** Optional fields in the Save form sit behind "More details". */
async function openMoreDetails(dialog: import("@playwright/test").Locator) {
  const more = dialog.getByRole("button", { name: /More details/ });
  if (await more.isVisible()) await more.click();
}


/**
 * Smart Inbox: a post saved without a collection lands in the inbox with a
 * suggestion based on where the same author's posts were filed; filing, undo
 * and "done" work.
 */
const run = Date.now().toString(36);

async function savePost(page: Page, url: string, title: string, opts: { author?: string; collection?: string } = {}) {
  await page.getByRole("button", { name: "Save post" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Save a post or link" });
  await dialog.getByLabel("Link", { exact: true }).fill(url);
  await expect(dialog.locator("#post-url-status")).not.toContainText(/already|valid/i);
  await dialog.getByLabel("Title").fill(title);
  if (opts.author) await openMoreDetails(dialog);
  if (opts.author) await dialog.getByLabel(/^Author/).fill(opts.author);
  if (opts.collection) await dialog.getByLabel("Collection").selectOption({ label: opts.collection });
  await dialog.getByRole("button", { name: "Save post" }).click();
  await expect(page.getByText("Post saved").first()).toBeVisible();
  await expect(dialog).toBeHidden();
}

test("inbox: suggestions, file, undo and done", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Grace");
  await page.getByLabel("Email").fill(`e2e-inbox-${run}@example.test`);
  await page.getByLabel("Password").fill(`E2e-${run}-password!`);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });

  await page.getByRole("button", { name: "New collection", exact: true }).click();
  const create = page.getByRole("dialog", { name: "New collection" });
  await create.getByLabel("Name").fill("Growth ideas");
  await create.getByRole("button", { name: "Create collection" }).click();
  await expect(page).toHaveURL(/\/collections\//);

  // Filed straight into a collection: not in the inbox.
  await savePost(page, `https://example.com/filed-${run}`, "Pricing teardown", { author: "Jane Doe", collection: "Growth ideas" });
  // Saved without a collection: lands in the inbox.
  await savePost(page, `https://example.com/new-${run}`, "Retention loops", { author: "Jane Doe", collection: "Unsorted" });
  await savePost(page, `https://blog.example.org/other-${run}`, "Weekend reading", { collection: "Unsorted" });

  const inboxLink = page.getByRole("link", { name: /^Inbox/ });
  await expect(inboxLink).toContainText("2");
  await inboxLink.click();
  await expect(page.getByText("2 items to organise")).toBeVisible();

  // The oldest first; the suggestion explains itself and is preselected.
  const card = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Retention loops" }) });
  const suggestion = card.getByRole("button", { name: /Growth ideas/ });
  await expect(suggestion).toContainText("1 post by Jane Doe is here");
  await expect(suggestion).toHaveAttribute("aria-pressed", "true");
  await expect(card.getByLabel("Collection for Retention loops")).toHaveValue(/[0-9a-f-]{36}/);

  await card.getByRole("button", { name: "File Retention loops" }).click();
  await expect(page.getByText("Filed in Growth ideas")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Retention loops" })).toHaveCount(0);
  await expect(inboxLink).toContainText("1");

  // Undo puts it back.
  await page.getByRole("button", { name: "Undo" }).click();
  await page.mouse.move(10, 10); // hovering keeps toasts open, and they'd cover the cards
  await expect(page.getByRole("heading", { name: "Retention loops" })).toBeVisible();
  await expect(inboxLink).toContainText("2");

  // A post with no suggestions can be marked done; it stays in the library.
  const other = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Weekend reading" }) });
  await expect(other.getByLabel("Suggestions")).toHaveCount(0);
  await other.getByRole("button", { name: "Mark Weekend reading as done" }).click();
  await expect(page.getByRole("heading", { name: "Weekend reading" })).toHaveCount(0);

  // Mark all as done empties the inbox.
  await page.getByRole("button", { name: "Mark all as done" }).click();
  await page.getByRole("dialog", { name: "Mark all as done?" }).getByRole("button", { name: "Mark all as done" }).click();
  await expect(page.getByText("Inbox zero")).toBeVisible();
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await expect(page.getByRole("link", { name: "Weekend reading" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Retention loops" })).toBeVisible();
});
