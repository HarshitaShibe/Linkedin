import { expect, test, type Browser, type Page } from "@playwright/test";

/**
 * Personal notes + collaboration: on a workspace post, an editor keeps private
 * notes nobody else sees and starts a discussion; the owner reads and moderates
 * it; a viewer reads it but can't comment.
 */
const run = Date.now().toString(36);
const password = `E2e-${run}-password!`;

async function signUp(browser: Browser, name: string) {
  const page = await (await browser.newContext()).newPage();
  const email = `e2e-collab-${name.toLowerCase()}-${run}@example.test`;
  await page.goto("/signup");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });
  return { page, email };
}

async function invite(page: Page, email: string, role: "editor" | "viewer") {
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("combobox", { name: "Role" }).selectOption(role);
  await page.getByRole("button", { name: "Invite" }).click();
  await expect(page.getByRole("list", { name: "Pending invitations" })).toContainText(email);
}

async function joinAndOpen(page: Page, title: string) {
  await page.getByRole("link", { name: "Shared with you" }).click();
  await page.getByRole("button", { name: "Join Reading club" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  await page.getByRole("link", { name: "Library", exact: true }).click();
  await page.getByRole("link", { name: title, exact: true }).click();
  await expect(page.getByRole("heading", { name: /Discussion/ })).toBeVisible();
}

test("collaboration: private notes stay private; editors discuss, viewers read", async ({ browser }) => {
  test.setTimeout(240_000);
  const owner = await signUp(browser, "Ada");
  const editor = await signUp(browser, "Grace");
  const viewer = await signUp(browser, "Alan");
  const o = owner.page;
  const title = "Reranker survey";

  // Owner creates the workspace, invites both and saves a post.
  await o.getByLabel("Library", { exact: true }).selectOption({ label: "+ New workspace…" });
  const create = o.getByRole("dialog", { name: "New workspace" });
  await create.getByLabel("Name").fill("Reading club");
  await create.getByRole("button", { name: "Create workspace" }).click();
  await expect(o).toHaveURL(/\/workspace$/);
  await invite(o, editor.email, "editor");
  await invite(o, viewer.email, "viewer");

  await o.getByRole("link", { name: "Overview" }).click();
  await o.getByRole("button", { name: "Save post" }).first().click();
  const dialog = o.getByRole("dialog", { name: "Save a post or link" });
  await dialog.getByLabel("Link", { exact: true }).fill(`https://example.com/rerankers-${run}`);
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByRole("button", { name: "Save post" }).click();
  await expect(dialog).toBeHidden();

  // The editor joins, writes a private note and comments.
  const e = editor.page;
  await joinAndOpen(e, title);
  await expect(e.getByText(/Team notes/).first()).toBeVisible();
  await e.getByLabel(/My private notes/).fill("Grace only: compare with our baseline");
  await expect(e.locator("#private-notes-status")).toHaveText("Saved", { timeout: 15_000 });
  await e.getByLabel("Add a comment").fill("Can we try two of these on our data?");
  await e.getByRole("button", { name: "Post comment" }).click();
  await expect(e.getByRole("heading", { name: "Discussion · 1" })).toBeVisible();

  // The private note survives a reload; the comment can be edited.
  await e.reload();
  await expect(e.getByLabel(/My private notes/)).toHaveValue("Grace only: compare with our baseline");
  const mine = e.getByRole("listitem", { name: "Comment by You" });
  await mine.getByRole("button", { name: "Edit comment" }).click();
  await mine.getByLabel("Edit comment text").fill("Can we try two of these on our dataset?");
  await mine.getByRole("button", { name: "Save" }).click();
  await expect(mine).toContainText("our dataset?");
  await expect(mine).toContainText("edited");

  // The viewer reads the discussion but can't comment; nobody else sees Grace's private note.
  const v = viewer.page;
  await joinAndOpen(v, title);
  const fromGrace = v.getByRole("listitem", { name: `Comment by ${editor.email}` });
  await expect(fromGrace).toContainText("our dataset?");
  await expect(fromGrace.getByRole("button")).toHaveCount(0);
  await expect(v.getByLabel("Add a comment")).toHaveCount(0);
  await expect(v.getByText(/view-only access/)).toBeVisible();
  await expect(v.getByLabel(/My private notes/)).toHaveValue("");
  await expect(v.getByText("compare with our baseline")).toHaveCount(0);

  // My Notes: Grace finds her private note there, marked Private; the owner sees no notes at all.
  await e.getByRole("link", { name: "My Notes" }).click();
  const gracesNote = e.getByRole("listitem").filter({ hasText: "Grace only: compare with our baseline" });
  await expect(gracesNote).toContainText("Private");
  await expect(gracesNote.getByRole("link", { name: title })).toHaveAttribute("href", /\/posts\//);
  await o.getByRole("link", { name: "My Notes" }).click();
  await expect(o.getByRole("heading", { name: "No notes yet" })).toBeVisible();
  await expect(o.getByText("compare with our baseline")).toHaveCount(0);

  // The owner sees the comment (not the note) and can remove it as an admin.
  await o.getByRole("link", { name: "Library", exact: true }).click();
  await o.getByRole("link", { name: title, exact: true }).click();
  await expect(o.getByLabel(/My private notes/)).toHaveValue("");
  const asOwner = o.getByRole("listitem", { name: `Comment by ${editor.email}` });
  await expect(asOwner.getByRole("button", { name: "Edit comment" })).toHaveCount(0);
  await asOwner.getByRole("button", { name: "Delete comment" }).click();
  const confirm = o.getByRole("dialog", { name: "Delete this comment?" });
  await expect(confirm).toContainText("as an admin");
  await confirm.getByRole("button", { name: "Delete comment" }).click();
  await expect(o.getByText("Comment deleted").first()).toBeVisible();
  await expect(o.getByText("No comments yet.", { exact: false })).toBeVisible();
});
