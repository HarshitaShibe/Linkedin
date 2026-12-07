import { expect, test } from "@playwright/test";

/** Overview quick save, the Library's source filter and grid/list view, and the honest "what's kept" note. */
const run = Date.now().toString(36);

test("quick save, source filter, list view and what is kept", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Grace");
  await page.getByLabel("Email").fill(`e2e-library-${run}@example.test`);
  await page.getByLabel("Password").fill(`E2e-${run}-password!`);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await expect(page.getByRole("heading", { name: "Save something worth keeping" })).toBeVisible();

  // Quick save: type a link, press Save, finish in the dialog with the link filled in.
  const quick = page.getByLabel("Link to save");
  const items = [
    { url: `https://www.linkedin.com/posts/jane-doe_hiring-activity-7${run.replace(/\D/g, "").padEnd(18, "1").slice(0, 18)}-abcd`, title: "Hiring notes" },
    { url: `https://github.com/example/repo-${run}`, title: "A useful repo" },
    { url: `https://arxiv.org/abs/2401.${run.slice(-5)}`, title: "A useful paper" },
  ];
  for (const item of items) {
    await quick.fill(item.url);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Save a post or link" });
    await expect(dialog.getByLabel("Link", { exact: true })).toHaveValue(item.url);
    await expect(dialog.locator("#post-url-status")).not.toContainText(/already|valid/i);
    await dialog.getByLabel("Title").fill(item.title);
    await dialog.getByRole("button", { name: "Save post" }).click();
    await expect(dialog).toBeHidden();
    await expect(quick).toHaveValue("");
  }

  // Source filter.
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await expect(page.getByText("3 items")).toBeVisible();
  const sources = page.getByRole("group", { name: "Filter by source" });
  await sources.getByRole("button", { name: "GitHub" }).click();
  await expect(page).toHaveURL(/source=github/);
  await expect(page.getByText("1 item", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "A useful repo" })).toBeVisible();
  await expect(sources.getByRole("button", { name: "GitHub" })).toHaveAttribute("aria-pressed", "true");
  await sources.getByRole("button", { name: "Papers" }).click();
  await expect(page.getByRole("heading", { name: "A useful paper" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "A useful repo" })).toHaveCount(0);
  await sources.getByRole("button", { name: "YouTube" }).click();
  await expect(page.getByText("No matching posts")).toBeVisible();
  await sources.getByRole("button", { name: "All" }).click();
  await expect(page.getByText("3 items")).toBeVisible();

  // List view is remembered across reloads, and rendered by the server that way.
  await page.getByRole("button", { name: "List view" }).click();
  await expect(page.getByRole("button", { name: "List view" })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.getByRole("button", { name: "List view" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Grid view" }).click();
  await expect(page.getByRole("button", { name: "Grid view" })).toHaveAttribute("aria-pressed", "true");

  // The detail page says what is (and isn't) kept.
  await page.getByRole("link", { name: "Hiring notes" }).click();
  await expect(page.getByText("not a copy of the post")).toBeVisible();
  await expect(page.getByText("LinkedIn", { exact: true }).first()).toBeVisible();

  // A note written on the post page appears in My Notes, where it can be searched.
  await page.getByLabel("Notes", { exact: true }).fill("Ask about the interview loop in round two");
  await expect(page.locator("#detail-notes-status")).toContainText("Saved", { timeout: 15_000 });
  await page.getByRole("link", { name: "My Notes" }).click();
  await expect(page.getByText("1 note")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "interview loop" })).toContainText("Hiring notes");
  await page.getByLabel("Search your notes").fill("round two");
  await page.getByLabel("Search your notes").press("Enter");
  await expect(page.getByText(/1 note\s+matching/)).toBeVisible();
  await page.getByLabel("Search your notes").fill("nothing like this");
  await page.getByLabel("Search your notes").press("Enter");
  await expect(page.getByRole("heading", { name: "No notes match" })).toBeVisible();
});
