import { expect, test, type Browser, type Page } from "@playwright/test";

/** Optional fields in the Save form sit behind "More details". */
async function openMoreDetails(dialog: import("@playwright/test").Locator) {
  const more = dialog.getByRole("button", { name: /More details/ });
  if (await more.isVisible()) await more.click();
}


/**
 * Workspaces: create one, add a post, invite a viewer who joins and can only
 * read, keep personal libraries separate, then delete the workspace.
 */
const run = Date.now().toString(36);
const password = `E2e-${run}-password!`;

async function signUp(browser: Browser, name: string) {
  const page = await (await browser.newContext()).newPage();
  const email = `e2e-ws-${name.toLowerCase()}-${run}@example.test`;
  await page.goto("/signup");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });
  return { page, email };
}

async function savePost(page: Page, url: string, title: string, notes: string) {
  await page.getByRole("button", { name: "Save post" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Save a post or link" });
  await dialog.getByLabel("Link", { exact: true }).fill(url);
  await expect(dialog.locator("#post-url-status")).not.toContainText(/already|valid/i);
  await dialog.getByLabel("Title").fill(title);
  await openMoreDetails(dialog);
  await dialog.getByLabel(/^Notes/).fill(notes);
  await dialog.getByRole("button", { name: "Save post" }).click();
  await expect(page.getByText("Post saved").first()).toBeVisible();
  await expect(dialog).toBeHidden();
}

test("workspace: create, invite a viewer, read-only access, separate libraries, delete", async ({ browser }) => {
  test.setTimeout(180_000);
  const owner = await signUp(browser, "Ada");
  const viewer = await signUp(browser, "Alan");
  const page = owner.page;
  const url = `https://example.com/team-paper-${run}`;

  // Create a workspace from the switcher.
  await page.getByLabel("Library", { exact: true }).selectOption({ label: "+ New workspace…" });
  const create = page.getByRole("dialog", { name: "New workspace" });
  await create.getByLabel("Name").fill("Lab notes");
  await create.getByLabel("Type").selectOption("research");
  await create.getByRole("button", { name: "Create workspace" }).click();
  await expect(page).toHaveURL(/\/workspace$/);
  await expect(page.getByRole("heading", { name: "Lab notes" })).toBeVisible();
  await expect(page.getByLabel("Library", { exact: true })).toHaveValue(/[0-9a-f-]{36}/);

  // Invite the viewer.
  await page.getByLabel("Email address").fill(viewer.email);
  await page.getByRole("combobox", { name: "Role" }).selectOption("viewer");
  await page.getByRole("button", { name: "Invite" }).click();
  await expect(page.getByRole("list", { name: "Pending invitations" })).toContainText(viewer.email);

  // Save a post into the workspace; notes are marked as shared.
  await page.getByRole("link", { name: "Overview" }).click();
  await page.getByRole("button", { name: "Save post" }).first().click();
  await expect(page.getByRole("dialog", { name: "Save a post or link" }).getByText(/visible to everyone in this workspace/).first()).toBeVisible();
  await page.keyboard.press("Escape");
  await savePost(page, url, "Team paper", "discuss on Friday");

  // The personal library doesn't contain it.
  await page.getByLabel("Library", { exact: true }).selectOption({ label: "Personal library" });
  await expect(page.getByText("Start with one LinkedIn post you don't want to lose.")).toBeVisible();

  // The viewer joins from Shared with you and can read, not change.
  const v = viewer.page;
  await v.getByRole("link", { name: "Shared with you" }).click();
  await v.getByRole("button", { name: "Join Lab notes" }).click();
  await expect(v).toHaveURL(/\/dashboard/);
  await expect(v.getByText("View only", { exact: true })).toBeVisible();
  await v.getByRole("link", { name: "Library", exact: true }).click();
  await expect(v.getByRole("link", { name: "Team paper", exact: true })).toBeVisible();
  await expect(v.getByRole("button", { name: "Save post" })).toHaveCount(0);
  await expect(v.getByRole("button", { name: "Add to favorites" })).toHaveCount(0);
  await v.getByRole("link", { name: "Team paper", exact: true }).click();
  await expect(v.getByText("discuss on Friday")).toBeVisible();
  await expect(v.getByRole("button", { name: "Edit" })).toHaveCount(0);

  // Members & settings shows the roles; the viewer can't manage anyone.
  await v.getByRole("link", { name: "Members & settings" }).click();
  await expect(v.getByRole("list", { name: "Members" })).toContainText(owner.email);
  await expect(v.getByRole("heading", { name: "Invite people" })).toHaveCount(0);

  // The owner deletes the workspace; the viewer loses access.
  await page.getByLabel("Library", { exact: true }).selectOption({ label: "Lab notes" });
  await page.getByRole("link", { name: "Members & settings" }).click();
  await expect(page.getByRole("list", { name: "Members" })).toContainText(viewer.email);
  await page.getByRole("button", { name: "Delete workspace" }).click();
  const confirm = page.getByRole("dialog", { name: "Delete “Lab notes”?" });
  await expect(confirm.getByRole("button", { name: "Delete workspace" })).toBeDisabled();
  await confirm.getByLabel(/Type .* to confirm/).fill("Lab notes");
  await confirm.getByRole("button", { name: "Delete workspace" }).click();
  await expect(page.getByText("Workspace deleted").first()).toBeVisible();
  await expect(page.getByLabel("Library", { exact: true })).toHaveValue("");

  await v.goto("/posts");
  await expect(v.getByLabel("Library", { exact: true })).toHaveValue("");
  await expect(v.getByRole("link", { name: "Team paper", exact: true })).toHaveCount(0);
});
