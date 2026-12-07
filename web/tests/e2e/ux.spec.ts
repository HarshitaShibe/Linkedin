import { expect, test, type Page } from "@playwright/test";

/**
 * The five UX fixes from docs/UX_AUDIT.md, exercised in the real app:
 * failed requests, notes autosave, bulk actions, the Overview and Quick Save, and sharing status.
 */
const run = Date.now().toString(36);

async function signUp(page: Page) {
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Ux Tester");
  await page.getByLabel("Email").fill(`e2e-ux-${run}@example.test`);
  await page.getByLabel("Password").fill(`Ux-${run}-password!`);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });
}

/** Quick save: the link field has focus, so paste + Enter is all it takes. */
async function quickSave(page: Page, url: string, title: string) {
  await page.getByRole("button", { name: "Save post" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Save a post or link" });
  await expect(dialog.getByLabel("Link", { exact: true })).toBeFocused();
  await page.keyboard.type(url);
  await expect(dialog.locator("#post-url-status")).not.toContainText(/already|not a post|valid/i);
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByLabel("Title").press("Enter");
  await expect(page.getByText("Post saved").first()).toBeVisible();
  await expect(dialog).toBeHidden();
}

async function newCollection(page: Page, name: string) {
  await page.getByRole("button", { name: "New collection", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "New collection" });
  await expect(dialog.getByLabel("Name")).toBeFocused();
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("button", { name: "Create collection" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
}

test.describe.configure({ mode: "serial" });

test("Postshelf UX: save, organise, retrieve, recover", async ({ page, context }) => {
  test.setTimeout(240_000);
  await signUp(page);

  // Quick Save keeps optional fields out of the way until asked for.
  await page.getByRole("button", { name: "Save post" }).first().click();
  let dialog = page.getByRole("dialog", { name: "Save a post or link" });
  await expect(dialog.getByLabel(/^Notes/)).toBeHidden();
  await dialog.getByRole("button", { name: /More details/ }).click();
  await expect(dialog.getByLabel(/^Notes/)).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();

  await quickSave(page, `https://example.com/ux-${run}/one`, "Evaluating retrieval systems");
  await quickSave(page, `https://example.com/ux-${run}/two`, "Pricing pages that convert");
  await quickSave(page, `https://example.com/ux-${run}/three`, "Old conference notes");

  // Overview: posts saved without a collection wait in the inbox.
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Inbox · 3" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Organise" })).toHaveAttribute("href", "/inbox");

  await newCollection(page, "Research");
  await expect(page.getByRole("button", { name: /Private/ })).toBeVisible();

  // Post page: notes autosave, collection changes in place.
  await page.goto("/posts");
  await page.getByRole("link", { name: "Evaluating retrieval systems" }).click();
  const notes = page.getByLabel("Notes", { exact: true });
  await notes.fill("Golden sets beat vibes.");
  await expect(page.locator("#detail-notes-status")).toHaveText("Saved");
  await page.reload();
  await expect(page.getByLabel("Notes", { exact: true })).toHaveValue("Golden sets beat vibes.");
  await page.getByRole("combobox", { name: "Collection" }).selectOption({ label: "Research" });
  await expect(page.getByText("Moved to Research")).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Research" })).toBeVisible();

  // Opening the original puts the post under "Continue reading".
  const popupPromise = context.waitForEvent("page");
  await page.getByRole("button", { name: "Open on example.com" }).click();
  await (await popupPromise).close();
  await page.goto("/dashboard");
  await expect(page.getByRole("region", { name: "Continue reading" }).getByRole("link", { name: /Evaluating retrieval systems/ })).toBeVisible();

  // A failed request shows an error and leaves the page usable.
  await page.goto("/posts");
  await page.route("**/posts**", (route) => (route.request().method() === "POST" ? route.abort("internetdisconnected") : route.continue()));
  const card = page.getByRole("article").filter({ hasText: "Pricing pages that convert" });
  await card.getByRole("button", { name: "Add to favorites" }).click();
  await expect(page.getByText(/nothing was changed/).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Add to favorites" })).toHaveAttribute("aria-pressed", "false");
  await page.unroute("**/posts**");

  // Bulk: move two posts, undo, then delete with confirmation.
  await page.reload();
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: "Select “Pricing pages that convert”" }).check();
  await page.getByRole("checkbox", { name: "Select “Old conference notes”" }).check();
  const bar = page.getByRole("toolbar", { name: "Actions for selected posts" });
  await expect(bar).toContainText("2 items selected");
  await bar.getByRole("combobox", { name: "Move selected posts to collection" }).selectOption({ label: "Research" });
  await expect(page.getByText("Moved 2 items")).toBeVisible();
  await expect(page.getByRole("article").filter({ hasText: "Old conference notes" }).getByRole("link", { name: "Research" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Undone")).toBeVisible();
  await expect(page.getByRole("article").filter({ hasText: "Old conference notes" }).getByRole("link", { name: "Research" })).toHaveCount(0);
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Inbox · 2" })).toBeVisible(); // undo put them back in the inbox

  await page.goto("/posts");
  await page.getByRole("button", { name: "Select", exact: true }).click();
  await page.getByRole("checkbox", { name: "Select “Old conference notes”" }).check();
  await page.getByRole("toolbar", { name: "Actions for selected posts" }).getByRole("button", { name: "Delete" }).click();
  dialog = page.getByRole("dialog", { name: "Delete 1 item?" });
  await dialog.getByRole("button", { name: "Delete 1 item" }).click();
  await expect(page.getByText("Deleted 1 item")).toBeVisible();
  await expect(page.getByRole("link", { name: "Old conference notes" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("toolbar", { name: "Actions for selected posts" })).toBeHidden();

  // Sharing status is visible without opening the share dialog.
  await page.goto("/collections");
  await page.getByRole("link", { name: /Research/ }).first().click();
  await page.getByRole("button", { name: /Private/ }).click();
  await page.getByRole("switch", { name: "Share with anyone who has the link" }).click();
  await expect(page.getByRole("dialog").getByRole("textbox").first()).toHaveValue(/\/s\//);
  await page.keyboard.press("Escape");
  await expect(page.getByText("Shared with anyone with the link")).toBeVisible();
  await page.goto("/collections");
  await expect(page.getByRole("link", { name: /Research.*Shared with anyone with the link/ })).toBeVisible();

  // Pinned collections: pin from the card, see it first on the Overview, unpin from its page.
  await page.getByRole("button", { name: "Pin Research" }).click();
  await expect(page.getByText("Pinned Research")).toBeVisible();
  await page.goto("/dashboard");
  const pinned = page.getByRole("region", { name: "Pinned collections" });
  await expect(pinned.getByRole("link", { name: /Research/ })).toBeVisible();
  await pinned.getByRole("link", { name: /Research/ }).click();
  await page.getByRole("button", { name: "Unpin Research" }).click();
  await expect(page.getByText("Unpinned Research")).toBeVisible();
  await page.goto("/dashboard");
  await expect(page.getByRole("region", { name: "Pinned collections" })).toHaveCount(0);
  await expect(page.getByText("Tip: pin a collection")).toBeVisible();
});
