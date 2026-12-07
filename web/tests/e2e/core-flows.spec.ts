import { expect, test, type Page } from "@playwright/test";

/** Optional fields in the Save form sit behind "More details". */
async function openMoreDetails(dialog: import("@playwright/test").Locator) {
  const more = dialog.getByRole("button", { name: /More details/ });
  if (await more.isVisible()) await more.click();
}


/**
 * Critical user journeys against the real app + local Supabase
 * (email confirmations are disabled locally, so sign-up signs you in).
 */
const run = Date.now().toString(36);
const password = `E2e-${run}-password!`;

async function signUp(page: Page, name: string) {
  const email = `e2e-${name}-${run}@example.test`;
  await page.goto("/signup");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });
  return email;
}

async function savePost(page: Page, url: string, opts: { title?: string; notes?: string; tag?: string; collection?: string } = {}) {
  await page.getByRole("button", { name: "Save post" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Save a post or link" });
  await dialog.getByLabel("Link", { exact: true }).fill(url);
  await expect(dialog.locator("#post-url-status")).not.toContainText(/already|not a post|valid/i);
  if (opts.title) await dialog.getByLabel("Title").fill(opts.title);
  if (opts.collection) await dialog.getByLabel("Collection").selectOption({ label: opts.collection });
  if (opts.tag) {
    await dialog.getByRole("combobox", { name: "Add tags" }).fill(opts.tag);
    await dialog.getByRole("combobox", { name: "Add tags" }).press("Enter");
    await expect(dialog.getByText(`#${opts.tag}`)).toBeVisible();
  }
  if (opts.notes) await openMoreDetails(dialog);
  if (opts.notes) await dialog.getByLabel(/^Notes/).fill(opts.notes);
  await dialog.getByRole("button", { name: "Save post" }).click();
  await expect(page.getByText("Post saved")).toBeVisible();
  await expect(dialog).toBeHidden();
}

test.describe.configure({ mode: "serial" });

test("signed-out users are redirected to login, keeping the target", async ({ page }) => {
  await page.goto("/posts?favorites=1");
  await expect(page).toHaveURL(/\/login\?next=%2Fposts%3Ffavorites%3D1/);
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
});

test("login shows a generic error for bad credentials", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(`nobody-${run}@example.test`);
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Incorrect email or password." })).toBeVisible();
});

test("full library workflow", async ({ page }) => {
  await signUp(page, "Ada");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Ada");
  await expect(page.getByText("Your library is empty")).toBeVisible();

  // Invalid URL is rejected client-side.
  await page.getByRole("button", { name: "Save post" }).first().click();
  let dialog = page.getByRole("dialog", { name: "Save a post or link" });
  await dialog.getByLabel("Link", { exact: true }).fill("javascript:alert(1)");
  await expect(dialog.getByText("Only web links (http:// or https://) can be saved.")).toBeVisible();
  await dialog.getByLabel("Link", { exact: true }).fill("http://192.168.1.1/admin");
  await expect(dialog.getByText("Links to local or private addresses can't be saved.")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();

  // Save a post: title is suggested from the slug; a new tag is created inline.
  const shareUrl = "https://www.linkedin.com/posts/janedoe_pricing-lessons-from-year-one-activity-7234567890123456789-AbCd?utm_source=share";
  await page.getByRole("button", { name: "Save post" }).first().click();
  dialog = page.getByRole("dialog", { name: "Save a post or link" });
  await dialog.getByLabel("Link", { exact: true }).fill(shareUrl);
  await expect(dialog.getByLabel("Title")).toHaveValue("Pricing lessons from year one");
  await dialog.getByRole("combobox", { name: "Add tags" }).fill("pricing");
  await dialog.getByRole("combobox", { name: "Add tags" }).press("Enter");
  await expect(dialog.getByText("#pricing")).toBeVisible();
  await openMoreDetails(dialog);
  await dialog.getByLabel(/^Notes/).fill("Anchor on value metric, not seats");
  await dialog.getByRole("button", { name: "Save post" }).click();
  await expect(page.getByText("Post saved")).toBeVisible();
  await expect(page.getByRole("link", { name: "Pricing lessons from year one" }).first()).toBeVisible();

  // Same post via a different URL form is detected as a duplicate.
  await page.getByRole("button", { name: "Save post" }).first().click();
  dialog = page.getByRole("dialog", { name: "Save a post or link" });
  await dialog.getByLabel("Link", { exact: true }).fill("https://www.linkedin.com/feed/update/urn:li:activity:7234567890123456789/");
  await expect(dialog.getByText(/Already saved as/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Save post" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();

  // Create a collection from the sidebar and save a post into it.
  await page.getByRole("button", { name: "New collection", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "New collection" });
  await dialog.getByLabel("Name").fill("Growth ideas");
  await dialog.getByRole("button", { name: "Create collection" }).click();
  await expect(page).toHaveURL(/\/collections\/[0-9a-f-]{36}/);
  await expect(page.getByRole("heading", { name: "Growth ideas" })).toBeVisible();
  await expect(page.getByText("This collection is empty")).toBeVisible();

  await savePost(page, "https://www.linkedin.com/feed/update/urn:li:activity:7111111111111111111/", {
    title: "Referral loops that worked",
    collection: "Growth ideas",
    notes: "Double-sided incentive",
  });
  await expect(page.getByRole("link", { name: "Referral loops that worked" })).toBeVisible();

  // Search inside a collection is scoped to that collection.
  await page.getByRole("searchbox", { name: "Search this collection" }).fill("value metric");
  await page.getByRole("searchbox", { name: "Search this collection" }).press("Enter");
  await expect(page).toHaveURL(/\/collections\/[0-9a-f-]{36}\?q=value\+metric/);
  await expect(page.getByText("No matching posts")).toBeVisible();

  // Library-wide search by notes text.
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await expect(page).toHaveURL(/\/posts$/);
  await page.getByRole("searchbox", { name: "Search your library" }).fill("value metric");
  await page.getByRole("searchbox", { name: "Search your library" }).press("Enter");
  await expect(page).toHaveURL(/\/posts\?q=value\+metric/);
  await expect(page.getByText(/1 item\s+matching/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Pricing lessons from year one" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Referral loops that worked" })).toHaveCount(0);

  await page.getByRole("searchbox", { name: "Search your library" }).fill("nothing-matches-this");
  await page.getByRole("searchbox", { name: "Search your library" }).press("Enter");
  await expect(page.getByText("No matching posts")).toBeVisible();

  // Filter by tag.
  await page.goto("/tags");
  await page.getByRole("link", { name: /#pricing/ }).click();
  await expect(page.getByRole("link", { name: "Pricing lessons from year one" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Referral loops that worked" })).toHaveCount(0);

  // Favorite → appears under Favorites.
  await page.goto("/posts");
  const card = page.getByRole("article").filter({ hasText: "Referral loops that worked" });
  await card.getByRole("button", { name: "Add to favorites" }).click();
  await expect(card.getByRole("button", { name: "Remove from favorites" })).toBeVisible();
  await page.getByRole("link", { name: "Favorites" }).first().click();
  await expect(page.getByRole("link", { name: "Referral loops that worked" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Pricing lessons from year one" })).toHaveCount(0);

  // Archive → leaves All posts, shows in Archive.
  await page.goto("/posts");
  const pricing = page.getByRole("article").filter({ hasText: "Pricing lessons from year one" });
  await pricing.hover();
  await pricing.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByText("Archived", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Pricing lessons from year one" })).toHaveCount(0);
  await page.goto("/posts?archived=1");
  await expect(page.getByRole("link", { name: "Pricing lessons from year one" })).toBeVisible();

  // Edit from the detail page, then move it into the collection.
  await page.getByRole("link", { name: "Pricing lessons from year one" }).click();
  await expect(page.getByRole("heading", { name: "Pricing lessons from year one" })).toBeVisible();
  await expect(page.getByLabel("Notes", { exact: true })).toHaveValue("Anchor on value metric, not seats");
  await page.getByRole("button", { name: "Edit" }).click();
  dialog = page.getByRole("dialog", { name: "Edit post" });
  await dialog.getByLabel("Title").fill("Pricing lessons (edited)");
  await dialog.getByLabel("Collection").selectOption({ label: "Growth ideas" });
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Post updated")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pricing lessons (edited)" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Growth ideas" })).toBeVisible();

  // Delete it.
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("dialog", { name: "Delete this post?" }).getByRole("button", { name: "Delete post" }).click();
  await expect(page).toHaveURL(/\/posts$/);
  await expect(page.getByText("Post deleted")).toBeVisible();

  // Remember a post URL for the isolation check, then sign out.
  await page.getByRole("link", { name: "Referral loops that worked" }).click();
  await expect(page).toHaveURL(/\/posts\/[0-9a-f-]{36}$/);
  const privateUrl = page.url();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);

  // A second user can't see the first user's post.
  await signUp(page, "Bea");
  await page.goto(privateUrl);
  await expect(page.getByText("This page doesn't exist")).toBeVisible();
  await page.goto("/posts");
  await expect(page.getByText("Your library is empty")).toBeVisible();
});

test("save a link from any website: tracking removed, site shown, searchable", async ({ page }) => {
  await signUp(page, "anylink");
  await page.getByRole("button", { name: "Save post" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Save a post or link" });
  await dialog.getByLabel("Link", { exact: true }).fill("https://www.example.com/blog/how-we-hire-engineers?utm_source=newsletter&ref=7");
  await expect(dialog.getByLabel("Title")).toHaveValue("How we hire engineers");
  await expect(dialog.locator("#post-url-status")).not.toContainText(/already|valid|private/i);
  await dialog.getByRole("button", { name: "Save post" }).click();
  await expect(page.getByText("Post saved")).toBeVisible();

  await page.goto("/posts");
  const card = page.getByRole("article").filter({ hasText: "How we hire engineers" });
  await expect(card.getByText("example.com", { exact: true })).toBeVisible();
  await expect(card.getByRole("button", { name: "Open on example.com" })).toBeVisible();
  await card.getByRole("link", { name: "How we hire engineers" }).click();
  await expect(page.getByText("https://www.example.com/blog/how-we-hire-engineers?ref=7")).toBeVisible();

  // Same page, different tracking/scheme → duplicate.
  await page.getByRole("button", { name: "Save post" }).first().click();
  const again = page.getByRole("dialog", { name: "Save a post or link" });
  await again.getByLabel("Link", { exact: true }).fill("http://example.com/blog/how-we-hire-engineers/?ref=7&fbclid=x");
  await expect(again.getByText(/Already saved as/)).toBeVisible();
  await again.getByRole("button", { name: "Cancel" }).click();

  // Searchable by site name.
  await page.goto("/posts?q=example.com");
  await expect(page.getByRole("article").filter({ hasText: "How we hire engineers" })).toBeVisible();
});
