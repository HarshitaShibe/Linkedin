import { expect, test, type Page } from "@playwright/test";

/** Optional fields in the Save form sit behind "More details". */
async function openMoreDetails(dialog: import("@playwright/test").Locator) {
  const more = dialog.getByRole("button", { name: /More details/ });
  if (await more.isVisible()) await more.click();
}


/** Advanced search in the browser: operators, chips, highlighted note matches, the form and tips. */
const run = Date.now().toString(36);

async function savePost(page: Page, url: string, title: string, opts: { author?: string; notes?: string } = {}) {
  await page.getByRole("button", { name: "Save post" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Save a post or link" });
  await dialog.getByLabel("Link", { exact: true }).fill(url);
  await expect(dialog.locator("#post-url-status")).not.toContainText(/already|valid/i);
  await dialog.getByLabel("Title").fill(title);
  if (opts.author) await openMoreDetails(dialog);
  if (opts.author) await dialog.getByLabel(/^Author/).fill(opts.author);
  if (opts.notes) await openMoreDetails(dialog);
  if (opts.notes) await dialog.getByLabel(/^Notes/).fill(opts.notes);
  await dialog.getByRole("button", { name: "Save post" }).click();
  await expect(page.getByText("Post saved").first()).toBeVisible();
  await expect(dialog).toBeHidden();
}

async function search(page: Page, text: string) {
  const box = page.getByRole("searchbox", { name: "Search your library" });
  await page.waitForLoadState("networkidle");
  await box.fill(text);
  await expect(box).toHaveValue(text);
  await box.press("Enter");
  // Wait for this search to land before the next step (the box re-syncs to the URL).
  const expected = new URLSearchParams({ q: text }).toString();
  await expect.poll(() => new URL(page.url()).search.includes(expected)).toBe(true);
}

test("advanced search: operators, chips, highlights, form and tips", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Hedy");
  await page.getByLabel("Email").fill(`e2e-search-${run}@example.test`);
  await page.getByLabel("Password").fill(`E2e-${run}-password!`);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });

  await savePost(page, `https://arxiv.org/abs/${run}`, "Scaling laws paper", { author: "Jane Doe", notes: "Key idea: compute-optimal training experiments" });
  await savePost(page, `https://example.com/pricing-${run}`, "Pricing teardown", { author: "Sam Lee" });
  await savePost(page, `https://example.com/hiring-${run}`, "Hiring playbook", { author: "Jane Doe" });

  // Words match by stem inside notes; the note excerpt is highlighted.
  await search(page, "experiment");
  await expect(page.getByText(/1 item\s+matching/)).toBeVisible();
  const card = page.getByRole("article").filter({ hasText: "Scaling laws paper" });
  await expect(card.getByText("In your notes:")).toBeVisible();
  await expect(card.locator("mark")).toContainText(["experiment"]);
  await expect(page.getByLabel("Sort posts")).toHaveValue("relevance");

  // Operators become removable chips.
  await search(page, `author:"Jane Doe" -hiring`);
  await expect(page.getByRole("link", { name: "Scaling laws paper" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Hiring playbook" })).toHaveCount(0);
  await page.getByRole("button", { name: "Remove filter: not “hiring”" }).click();
  await expect(page).toHaveURL(/q=author%3A%22jane\+doe%22$/);
  await expect(page.getByRole("link", { name: "Hiring playbook" })).toBeVisible();
  await expect(page).toHaveURL(/q=author%3A%22jane\+doe%22$/);

  // A bad value is explained, not an error.
  await search(page, "is:shiny pricing");
  await expect(page.getByRole("note")).toContainText("is:shiny isn't known");
  await expect(page.getByRole("link", { name: "Pricing teardown" })).toBeVisible();

  // The Advanced form builds the query.
  await page.getByRole("button", { name: "Advanced" }).click();
  const form = page.getByRole("dialog", { name: "Advanced search" });
  await expect(form.getByLabel("All of these words")).toHaveValue("pricing");
  await form.getByLabel("All of these words").fill("");
  await form.getByLabel("Website").fill("arxiv.org");
  await form.getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("button", { name: "Remove filter: site: arxiv.org" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Scaling laws paper" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Pricing teardown" })).toHaveCount(0);

  // Tips list the operators.
  await page.getByRole("button", { name: "Search tips" }).click();
  await expect(page.getByRole("dialog", { name: "Search tips" })).toContainText("site:arxiv.org");
});
