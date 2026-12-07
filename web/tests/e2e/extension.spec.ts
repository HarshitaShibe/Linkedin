import { test as base, expect, chromium, type BrowserContext } from "@playwright/test";
import path from "node:path";
import os from "node:os";
import { mkdtempSync, rmSync } from "node:fs";

/**
 * Loads the real unpacked extension (../extension) into Chromium and drives:
 * connect from the web app → save from the popup → duplicate detection → revoke.
 */
const EXTENSION_DIR = path.resolve(__dirname, "../../../extension");
const EXTENSION_ID = "hgmnbcinbnelkpfdpckjbmmckgcflgmh"; // fixed by the "key" in manifest.json
const run = Date.now().toString(36);

// The extension APIs used inside sw.evaluate() (they run in the extension's service worker).
declare const chrome: {
  sidePanel: { open: unknown; getOptions(options: object): Promise<unknown> };
  storage: { session: { set(items: object): Promise<void>; get(key: string): Promise<unknown> } };
  tabs: {
    query(q: object): Promise<{ id?: number }[]>;
    sendMessage(tabId: number, message: object, options?: object): Promise<{ url: string | null }>;
  };
};

const test = base.extend<{ context: BrowserContext }>({
  context: async ({}, provide) => {
    const userDataDir = mkdtempSync(path.join(os.tmpdir(), "pw-ext-"));
    const context = await chromium.launchPersistentContext(userDataDir, {
      // Playwright's bundled Chromium by default; set E2E_EXTENSION_CHANNEL=msedge to use the system Edge
      // (needed on Windows builds where the bundled Chromium can't start).
      channel: process.env.E2E_EXTENSION_CHANNEL ?? "chromium",
      args: [`--disable-extensions-except=${EXTENSION_DIR}`, `--load-extension=${EXTENSION_DIR}`],
    });
    await provide(context);
    await context.close();
    rmSync(userDataDir, { recursive: true, force: true });
  },
});

test("connect, save from the popup and the side panel, detect duplicates, revoke", async ({ context, baseURL }) => {
  // Service worker is up and the ID matches the manifest key.
  const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  expect(new URL(sw.url()).host).toBe(EXTENSION_ID);

  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(`${baseURL}/signup`);
  await page.getByLabel("Name").fill("Ext Tester");
  await page.getByLabel("Email").fill(`e2e-ext-${run}@example.test`);
  await page.getByLabel("Password").fill(`Ext-${run}-password!`);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 60_000 });

  // A collection to pick in the popup.
  await page.getByRole("button", { name: "New collection", exact: true }).click();
  await page.getByRole("dialog", { name: "New collection" }).getByLabel("Name").fill("From extension");
  await page.getByRole("dialog", { name: "New collection" }).getByRole("button", { name: "Create collection" }).click();
  await expect(page).toHaveURL(/\/collections\//);

  // Popup before connecting shows the connect view.
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${EXTENSION_ID}/src/popup.html`);
  await expect(popup.getByRole("heading", { name: "Connect your library" })).toBeVisible();

  // Unknown extension IDs are refused by the web app.
  await page.goto(`${baseURL}/extension/connect?ext=${"a".repeat(32)}`);
  await expect(page.getByRole("heading", { name: "Unknown extension" })).toBeVisible();

  // Connect.
  await page.goto(`${baseURL}/extension/connect?ext=${EXTENSION_ID}`);
  await page.getByRole("button", { name: "Connect extension" }).click();
  await expect(page.getByRole("heading", { name: "Extension connected" })).toBeVisible();

  // Save via the popup (opened the way the context menu opens it).
  const postUrl = "https://www.linkedin.com/posts/janedoe_cold-email-templates-that-work-activity-7444444444444444444-AbCd";
  await popup.goto(`chrome-extension://${EXTENSION_ID}/src/popup.html?url=${encodeURIComponent(postUrl)}&window=1`);
  await expect(popup.getByLabel("Title")).toHaveValue("Cold email templates that work");
  // Preview: source and author handle from the link; no post text is shown.
  const preview = popup.getByRole("article", { name: "Link to save" });
  await expect(preview).toContainText("LinkedIn post · janedoe");
  await expect(preview).toContainText("Cold email templates that work");
  await popup.getByLabel("Collection", { exact: true }).selectOption({ label: "From extension" });

  // Tag chips: comma and Enter add, duplicates are skipped, Backspace removes the last.
  const tags = popup.getByLabel("Tags", { exact: true });
  const chips = popup.getByRole("list", { name: "Added tags" }).getByRole("listitem");
  await tags.fill("sales, SALES, temp");
  await tags.press("Enter");
  await expect(chips).toHaveText(["#sales", "#temp"]);
  await tags.press("Backspace");
  await expect(chips).toHaveText(["#sales"]);
  await tags.fill("#outreach");
  await tags.press("Enter");
  await popup.getByRole("button", { name: "Remove tag sales" }).click();
  await tags.fill("sales");
  await tags.press(",");
  await expect(chips).toHaveText(["#outreach", "#sales"]);

  // Notes start collapsed.
  await expect(popup.getByLabel("Notes", { exact: true })).toBeHidden();
  await popup.getByRole("button", { name: "Add a note" }).click();
  await expect(popup.getByLabel("Notes", { exact: true })).toBeFocused();
  await expect(popup.getByRole("button", { name: "Add a note" })).toBeHidden();
  await popup.getByLabel("Notes", { exact: true }).fill("Saved from the extension");

  // An empty title is explained, not sent.
  await popup.getByLabel("Title").fill("");
  await popup.getByRole("button", { name: "Save to Postshelf" }).click();
  await expect(popup.getByRole("alert")).toHaveText("Add a title so you can find this later.");
  await popup.getByLabel("Title").fill("Cold email templates that work");

  await popup.setViewportSize({ width: 360, height: 600 });
  await popup.screenshot({ path: test.info().outputPath("popup-form.png") });
  // Ctrl+Enter saves.
  await popup.getByLabel("Title").press("Control+Enter");
  await expect(popup.getByRole("heading", { name: "Saved to Postshelf" })).toBeVisible();
  await expect(popup.getByText("LinkedIn", { exact: true })).toBeVisible(); // source label
  await expect(popup.getByText("Cold email templates that work")).toBeVisible();
  // One primary action, no decorative arrows.
  await expect(popup.getByRole("link", { name: "View in Library", exact: true })).toBeVisible();
  await expect(popup.locator("main")).not.toContainText("↗");
  await expect(popup.getByRole("link", { name: "Library", exact: true })).toBeVisible();
  await popup.waitForTimeout(600); // let the checkmark finish drawing
  await popup.screenshot({ path: test.info().outputPath("popup-saved.png") });

  // Same post via the feed URL form → duplicate.
  await popup.goto(`chrome-extension://${EXTENSION_ID}/src/popup.html?url=${encodeURIComponent("https://www.linkedin.com/feed/update/urn:li:activity:7444444444444444444/")}`);
  await expect(popup.getByRole("heading", { name: "Already in your library" })).toBeVisible();
  await expect(popup.getByText("Cold email templates that work")).toBeVisible();
  await expect(popup.getByRole("link", { name: "Open in Library", exact: true })).toBeVisible();
  await expect(popup.locator("main")).not.toContainText("↗");

  // LinkedIn pages that aren't one post (served from local mocks; real LinkedIn is never contacted).
  await context.route("https://www.linkedin.com/**", (route) => {
    const body = LINKEDIN_MOCKS[route.request().url()];
    return body ? route.fulfill({ status: 200, contentType: "text/html", body }) : route.abort();
  });
  const li = await context.newPage();
  await li.setViewportSize({ width: 1000, height: 700 });
  const openOn = async (url: string) => {
    await li.goto(url);
    await li.bringToFront();
    const tabId = await sw.evaluate(async () => (await chrome.tabs.query({ active: true }))[0]?.id);
    // The content script loads at document_idle; wait until it answers.
    await expect
      .poll(() => sw.evaluate((id) => chrome.tabs.sendMessage(id!, { type: "postshelf:posts-in-view" }).then(() => true, () => false), tabId))
      .toBe(true);
    const before = await li.content();
    await popup.goto(`chrome-extension://${EXTENSION_ID}/src/popup.html?url=${encodeURIComponent(url)}&tab=${tabId}`);
    return { tabId, before };
  };

  // The feed: the posts on screen are offered (IDs and positions only), the middle one first in focus.
  const feedPage = await openOn("https://www.linkedin.com/feed/");
  await expect(popup.getByRole("heading", { name: "This is your feed, not a single post" })).toBeVisible();
  await expect(popup.getByText("Choose a post on your screen to save it.")).toBeVisible();
  const choices = popup.getByRole("list", { name: "Posts on your screen" }).getByRole("button");
  await expect(choices).toHaveCount(3);
  await expect(choices.nth(0)).toContainText("Top of your screen");
  await expect(choices.nth(1)).toContainText("Middle of your screen");
  await expect(choices.nth(1)).toBeFocused();
  await expect(choices.nth(2)).toContainText("Lower on your screen, partly visible");
  await expect(popup.getByLabel("Or paste a post link")).toBeVisible();
  await popup.screenshot({ path: test.info().outputPath("popup-linkedin-feed.png") });
  expect(await li.content()).toBe(feedPage.before); // nothing on LinkedIn changed
  await choices.nth(1).click();
  await expect(popup.getByText("https://www.linkedin.com/feed/update/urn:li:activity:7555555555555555552/")).toBeVisible();
  await expect(popup.getByText("Middle of your screen: the post you chose.")).toBeVisible();
  await popup.getByLabel("Title").fill("Picked from the feed");
  await popup.getByRole("button", { name: "Save to Postshelf" }).click();
  await expect(popup.getByRole("heading", { name: "Saved to Postshelf" })).toBeVisible();
  await expect(popup.getByText("LinkedIn", { exact: true })).toBeVisible();

  // A company page with one post on screen: straight to saving it.
  await openOn("https://www.linkedin.com/company/acme/");
  await expect(popup.getByLabel("Title")).toBeVisible();
  await expect(popup.getByText("The post on your screen.")).toBeVisible();
  await expect(popup.getByText("https://www.linkedin.com/feed/update/urn:li:activity:7666666666666666661/")).toBeVisible();

  // A profile with no post in view: explained, with the manual fallback. Never "can't be saved".
  await openOn("https://www.linkedin.com/in/someone/");
  await expect(popup.getByRole("heading", { name: "This is a profile, not a single post" })).toBeVisible();
  await expect(popup.getByText(/Scroll a post into view and open Postshelf again/)).toBeVisible();
  await expect(popup.getByRole("list", { name: "Posts on your screen" })).toHaveCount(0);
  await expect(popup.getByLabel("Or paste a post link")).toBeFocused();
  await popup.screenshot({ path: test.info().outputPath("popup-linkedin-profile.png") });
  // The paste fallback works; an already-saved post is recognised.
  await popup.getByLabel("Or paste a post link").fill("https://www.linkedin.com/feed/update/urn:li:activity:7555555555555555552/");
  await popup.getByLabel("Or paste a post link").press("Enter");
  await expect(popup.getByRole("heading", { name: "Already in your library" })).toBeVisible();
  await expect(popup.getByText("Picked from the feed")).toBeVisible();

  // Messages: never asked about, never read.
  await popup.goto(`chrome-extension://${EXTENSION_ID}/src/popup.html?url=${encodeURIComponent("https://www.linkedin.com/messaging/thread/123/")}`);
  await expect(popup.getByRole("heading", { name: "Messages aren't saved" })).toBeVisible();

  // A LinkedIn tab Postshelf can't talk to (e.g. open since before install): reload advice.
  await popup.goto(`chrome-extension://${EXTENSION_ID}/src/popup.html?url=${encodeURIComponent("https://www.linkedin.com/feed/")}&tab=999999`);
  await expect(popup.getByText(/Reload this tab so Postshelf can see the posts on it/)).toBeVisible();
  await li.close();

  // A link that can't be saved at all.
  await popup.goto(`chrome-extension://${EXTENSION_ID}/src/popup.html?url=${encodeURIComponent("http://localhost:9/private")}`);
  await expect(popup.getByRole("heading", { name: "This link can't be saved" })).toBeVisible();

  // Side panel (what the "Save to Postshelf" context menu opens). The API exists in this browser.
  expect(await sw.evaluate(() => typeof chrome.sidePanel?.open)).toBe("function");
  expect(await sw.evaluate(() => chrome.sidePanel.getOptions({}))).toMatchObject({ path: "src/popup.html?panel=1", enabled: true });
  const panelUrl = `chrome-extension://${EXTENSION_ID}/src/popup.html?panel=1`;
  await popup.goto(panelUrl);
  await expect(popup.getByRole("heading", { name: "Save a link" })).toBeVisible();
  await expect(popup.getByLabel("Link", { exact: true })).toHaveValue("");
  await expect(popup.getByRole("button", { name: "Continue" })).toBeDisabled();

  // Right-clicking a post while the panel is open hands its URL over (as the background worker does).
  const panelPost = "https://www.linkedin.com/feed/update/urn:li:activity:7555555555555555555/";
  await sw.evaluate((url) => chrome.storage.session.set({ pendingUrl: { url, at: Date.now() } }), panelPost);
  await expect(popup.getByLabel("Link", { exact: true })).toHaveValue(panelPost);
  await expect(popup.getByText("Captured from your right-click")).toBeVisible();
  // The handed-over URL is consumed, so it can't leak into a later save.
  expect(await sw.evaluate(() => chrome.storage.session.get("pendingUrl"))).toEqual({});

  // A URL handed over before the panel loads is picked up too, and it's the one used.
  const otherPost = "https://www.linkedin.com/posts/someone_hiring-tips-activity-7666666666666666666-XyZw";
  await popup.goto("about:blank"); // panel closed
  await sw.evaluate((url) => chrome.storage.session.set({ pendingUrl: { url, at: Date.now() } }), otherPost);
  await popup.goto(panelUrl);
  await expect(popup.getByLabel("Link", { exact: true })).toHaveValue(otherPost);
  await popup.getByLabel("Link", { exact: true }).fill(panelPost); // editable before continuing
  await popup.getByRole("button", { name: "Continue" }).click();
  await expect(popup.getByLabel("Title")).toBeVisible();
  await expect(popup.getByText(panelPost)).toBeVisible();
  await popup.getByLabel("Title").fill("Saved from the side panel");
  await popup.getByLabel("Collection", { exact: true }).selectOption({ label: "From extension" });
  await popup.getByLabel("Tags", { exact: true }).fill("panel");
  await popup.screenshot({ path: test.info().outputPath("panel-form.png") });
  await popup.getByRole("button", { name: "Save to Postshelf" }).click();
  await expect(popup.getByRole("heading", { name: "Saved to Postshelf" })).toBeVisible();

  // Where the URL came from is shown; LinkedIn post detection shows a waiting state first.
  const handOver = (pending: object) => sw.evaluate((p) => chrome.storage.session.set({ pendingUrl: { ...p, at: Date.now() } }), pending);
  await popup.goto(panelUrl);
  await handOver({ url: "https://www.linkedin.com/feed/", source: "page", detecting: true });
  await expect(popup.getByText("Finding the post you right-clicked…")).toBeVisible();
  await handOver({ url: "https://www.linkedin.com/feed/update/urn:li:activity:7111111111111111111/", source: "linkedin-post" });
  await expect(popup.getByText("The LinkedIn post you right-clicked.")).toBeVisible();
  await expect(popup.getByLabel("Link", { exact: true })).toHaveValue("https://www.linkedin.com/feed/update/urn:li:activity:7111111111111111111/");
  await handOver({ url: "https://img.example.com/chart.png", source: "image" });
  await expect(popup.getByText("The image you right-clicked.")).toBeVisible();
  await handOver({ url: "https://news.example.com/", source: "page", note: "That video isn't available as a web link." });
  await expect(popup.getByText("This page's address. That video isn't available as a web link.")).toBeVisible();
  await handOver({ url: null, source: "none", note: "Nothing here has a web address to save." });
  await expect(popup.getByText(/Nothing here has a web address to save/)).toBeVisible();
  await expect(popup.getByRole("button", { name: "Continue" })).toBeDisabled();

  // Links from any website work too; tracking parameters are removed and shown.
  await popup.goto(panelUrl);
  await popup.getByLabel("Link", { exact: true }).fill("https://news.example.org/2026/12/ai-hiring-trends?utm_source=feed&id=4");
  await popup.getByRole("button", { name: "Continue" }).click();
  await expect(popup.getByText("https://news.example.org/2026/12/ai-hiring-trends?id=4")).toBeVisible();
  await expect(popup.getByText("Removed tracking: utm_source")).toBeVisible();
  await expect(popup.getByLabel("Title")).toHaveValue("Ai hiring trends");
  await expect(popup.getByRole("article", { name: "Link to save" })).toContainText("news.example.org");
  // A new collection can be made right here; it's created, selected, and Enter doesn't save the link.
  const picker = popup.getByLabel("Collection", { exact: true });
  await popup.getByRole("button", { name: "New collection" }).click();
  const newName = popup.getByLabel("New collection name");
  await expect(newName).toBeFocused();
  await newName.press("Enter");
  await expect(popup.getByText("Name the collection.")).toBeVisible();
  await newName.fill("Quick list");
  await popup.screenshot({ path: test.info().outputPath("popup-new-collection.png"), animations: "disabled" });
  await newName.press("Enter");
  await expect(newName).toBeHidden();
  await expect(picker.locator("option:checked")).toHaveText("Quick list");
  await expect(popup.getByRole("heading", { name: "Saved to Postshelf" })).toHaveCount(0);
  // An existing name (any case) is selected instead of making a second one.
  await popup.getByRole("button", { name: "New collection" }).click();
  await newName.fill("from EXTENSION");
  await popup.getByRole("button", { name: "Create", exact: true }).click();
  await expect(picker.locator("option:checked")).toHaveText("From extension");
  await expect(picker.locator("option", { hasText: /from extension/i })).toHaveCount(1);
  // Escape cancels.
  await popup.getByRole("button", { name: "New collection" }).click();
  await newName.fill("Never made");
  await newName.press("Escape");
  await expect(newName).toBeHidden();
  await picker.selectOption({ label: "Quick list" });
  await popup.screenshot({ path: test.info().outputPath("popup-website.png") });
  await popup.getByRole("button", { name: "Save to Postshelf" }).click();
  await expect(popup.getByRole("heading", { name: "Saved to Postshelf" })).toBeVisible();

  // Local/private addresses are refused.
  await popup.goto(panelUrl);
  await popup.getByLabel("Link", { exact: true }).fill("http://169.254.169.254/latest/meta-data/");
  await popup.getByRole("button", { name: "Continue" }).click();
  await expect(popup.getByText("Links to local or private addresses can't be saved.")).toBeVisible();

  // A pasted LinkedIn profile link is explained, with a way to fix it.
  await popup.goto(panelUrl);
  await popup.getByLabel("Link", { exact: true }).fill("https://www.linkedin.com/in/someone/");
  await popup.getByRole("button", { name: "Continue" }).click();
  await expect(popup.getByRole("heading", { name: "This is a profile, not a single post" })).toBeVisible();
  await expect(popup.getByLabel("Or paste a post link")).toBeVisible();

  // Both saves are in the web library with their tags and collection.
  await page.goto(`${baseURL}/posts`);
  const card = page.getByRole("article").filter({ hasText: "Cold email templates that work" });
  await expect(card).toBeVisible();
  await expect(card.getByText("#sales")).toBeVisible();
  await expect(card.getByText("#outreach")).toBeVisible();
  await expect(card.getByText("From extension")).toBeVisible();
  const panelCard = page.getByRole("article").filter({ hasText: "Saved from the side panel" });
  await expect(panelCard).toBeVisible();
  await expect(panelCard.getByText("#panel")).toBeVisible();
  await expect(panelCard.getByText("From extension")).toBeVisible();
  const webCard = page.getByRole("article").filter({ hasText: "Ai hiring trends" });
  await expect(webCard.getByText("news.example.org", { exact: true })).toBeVisible();
  await expect(webCard.getByText("Quick list")).toBeVisible();
  await expect(page.getByRole("link", { name: /Never made/ })).toHaveCount(0);

  // Revoke the token in Settings → the popup asks to reconnect.
  await page.goto(`${baseURL}/settings`);
  await page.getByRole("button", { name: "Revoke Chrome extension" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Revoke token" }).click();
  await expect(page.getByText(/Token revoked/)).toBeVisible();
  await popup.goto(`chrome-extension://${EXTENSION_ID}/src/popup.html?url=${encodeURIComponent(postUrl)}`);
  await expect(popup.getByRole("heading", { name: "Connect your library" })).toBeVisible();
  await expect(popup.getByText(/connection to Postshelf has ended/)).toBeVisible();
});

// Local stand-ins for LinkedIn pages: post cards of real height, so "on screen" is meaningful.
const card = (attr: string, n: string, extra = "") =>
  `<div ${attr} style="height:280px;margin:0 0 20px;border:1px solid #ccc;box-sizing:border-box"><a href="https://www.linkedin.com/in/author${n}/">Author</a><p>Post ${n}</p>${extra}</div>`;
const LINKEDIN_MOCKS: Record<string, string> = {
  // Three cards in a 700px window: top, middle (with a comment and a reshared post inside), and one mostly below the fold.
  "https://www.linkedin.com/feed/": `<!doctype html><html><body style="margin:0"><main><div role="feed">
    ${card('data-urn="urn:li:activity:7555555555555555551"', "1")}
    ${card(
      'data-urn="urn:li:activity:7555555555555555552"',
      "2",
      '<div data-id="urn:li:comment:(urn:li:activity:7555555555555555552,7999)">A comment</div><div data-urn="urn:li:activity:7555555555555555509">Reshared post</div>',
    )}
    ${card('data-urn="urn:li:activity:7555555555555555553"', "3")}
    ${card('data-urn="urn:li:activity:7555555555555555554"', "4")}
  </div></main></body></html>`,
  "https://www.linkedin.com/company/acme/": `<!doctype html><html><body style="margin:0"><main><h1>Acme</h1><div style="height:200px"></div>
    <article style="height:300px"><a href="/feed/update/urn:li:activity:7666666666666666661/">3d</a><p>Company post</p></article>
    <div style="height:900px"></div></main></body></html>`,
  "https://www.linkedin.com/in/someone/": `<!doctype html><html><body style="margin:0"><main><h1>Someone</h1><p>About</p>
    <div style="height:1400px"></div>
    <div data-urn="urn:li:activity:7777777777777777771" style="height:300px">Far below the fold</div></main></body></html>`,
};

const MOCK_FEED = `<!doctype html><html><body>
  <main class="feed">
    <div data-urn="urn:li:activity:7111111111111111111">
      <a id="a-author" href="https://www.linkedin.com/in/alice/">Alice</a>
      <p id="a-text">Post A</p>
    </div>
    <article><a href="/feed/update/urn:li:activity:7222222222222222222/">2h</a><p id="b-text">Post B</p></article>
    <aside><p id="outside">Promoted</p></aside>
  </main></body></html>`;

test("on LinkedIn, the post under the right-click is identified (mock feed, no real LinkedIn)", async ({ context }) => {
  // Serve a local mock of the feed; every other linkedin.com request is blocked.
  await context.route("https://www.linkedin.com/**", (route) =>
    route.request().url() === "https://www.linkedin.com/feed/"
      ? route.fulfill({ status: 200, contentType: "text/html", body: MOCK_FEED })
      : route.abort(),
  );
  const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  const feed = await context.newPage();
  await feed.goto("https://www.linkedin.com/feed/");
  const before = await feed.content();

  const ask = () =>
    sw.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ active: true });
      return chrome.tabs.sendMessage(tab.id!, { type: "postshelf:post-at-click" });
    });

  await expect.poll(async () => {
    await feed.click("#a-text", { button: "right" });
    return (await ask().catch(() => null))?.url;
  }).toBe("https://www.linkedin.com/feed/update/urn:li:activity:7111111111111111111/");

  await feed.click("#a-author", { button: "right" });
  expect((await ask()).url).toBe("https://www.linkedin.com/feed/update/urn:li:activity:7111111111111111111/");
  await feed.click("#b-text", { button: "right" });
  expect((await ask()).url).toBe("https://www.linkedin.com/feed/update/urn:li:activity:7222222222222222222/");
  await feed.click("#outside", { button: "right" });
  expect((await ask()).url).toBeNull();

  // The script changes nothing on the page.
  expect(await feed.content()).toBe(before);
});
