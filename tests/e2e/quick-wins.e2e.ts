import { test, expect, seedBookmarks, configureProvider, listBookmarks, type Page } from "./fixtures";

async function createBookmark(page: Page, title: string, url: string, parentId = "1") {
  await page.evaluate(([t, u, p]) => chrome.bookmarks.create({ parentId: p, title: t, url: u }), [title, url, parentId] as const);
}

test("the dashboard refreshes live when bookmarks change in the browser", async ({ openPopup }) => {
  const page = await openPopup();
  await seedBookmarks(page, {
    uncategorized: [
      { title: "One", url: "https://example.com/1" },
      { title: "Two", url: "https://example.com/2" },
    ],
  });
  await page.reload();
  await expect(page.getByText("2 bookmarks aren't in a folder")).toBeVisible();

  // No reload from here on: the popup must pick the changes up by itself
  await createBookmark(page, "Three", "https://example.com/3");
  await expect(page.getByText("3 bookmarks aren't in a folder")).toBeVisible();

  await page.evaluate(() => chrome.bookmarks.create({ parentId: "1", title: "Brand new folder" }));
  await expect(page.getByText("1 empty folder")).toBeVisible();

  await page.evaluate(async () => {
    const [bar] = await chrome.bookmarks.getSubTree("1");
    const three = bar.children.find((c: { title: string }) => c.title === "Three");
    await chrome.bookmarks.remove(three.id);
  });
  await expect(page.getByText("2 bookmarks aren't in a folder")).toBeVisible();
});

test("deleting broken links from the health results updates the dashboard", async ({ openPopup, mock }) => {
  const page = await openPopup();
  await seedBookmarks(page, {
    uncategorized: [
      { title: "Working page", url: `${mock.origin}/site/ok` },
      { title: "Missing one", url: `${mock.origin}/site/missing` },
      { title: "Missing two", url: `${mock.origin}/site/missing?two` },
    ],
  });
  await page.reload();

  await page.getByRole("button", { name: "Health", exact: true }).click();
  await page.getByRole("button", { name: "Run Health Check" }).click();
  await expect(page.getByText("Missing one")).toBeVisible();

  await page.getByRole("button", { name: "Delete Broken" }).click();
  await expect(page.getByText(/Delete 2 broken\/error\/timeout bookmarks\?/)).toBeVisible();
  // The confirmation bar has its own Delete button; the rows have per-bookmark ones too
  const bar = page.getByText(/Delete 2 broken\/error\/timeout bookmarks\?/).locator("xpath=..");
  await bar.getByRole("button", { name: "Delete All", exact: true }).click();

  await expect.poll(async () => (await listBookmarks(page)).map((b) => b.title)).toEqual(["Working page"]);

  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  await expect(page.getByText(/dead links? found/)).toHaveCount(0);
});

test("search finds bookmarks by title, and shows the empty and no-result states", async ({ openPopup }) => {
  const page = await openPopup();
  await seedBookmarks(page, {
    uncategorized: [
      { title: "GitHub repo", url: "https://github.com/a" },
      { title: "Gitea docs", url: "https://gitea.io/docs" },
      { title: "Cooking recipe", url: "https://recipes.example.com/pasta" },
    ],
  });
  await page.reload();

  await page.getByRole("button", { name: /^Search bookmarks/ }).click();
  await expect(page.getByText("Type to search your bookmarks")).toBeVisible();

  const box = page.getByPlaceholder("Search bookmarks...");
  await box.fill("git");
  await expect(page.getByText("GitHub repo")).toBeVisible();
  await expect(page.getByText("Gitea docs")).toBeVisible();
  await expect(page.getByText("Cooking recipe")).toHaveCount(0);

  await box.fill("zzzzzz");
  await expect(page.getByText("No bookmarks found")).toBeVisible();

  await box.fill("");
  await expect(page.getByText("Type to search your bookmarks")).toBeVisible();

  await page.getByRole("button", { name: "Close search" }).click();
  await expect(page.getByPlaceholder("Search bookmarks...")).toHaveCount(0);

  // The keyboard shortcut opens it as well
  await page.keyboard.press("Control+f");
  await expect(page.getByPlaceholder("Search bookmarks...")).toBeFocused();
});

test("long lists are paginated 50 at a time", async ({ openPopup }) => {
  const page = await openPopup();
  const many = Array.from({ length: 120 }, (_, i) => ({ title: `Item ${i + 1}`, url: `https://example.com/${i + 1}` }));
  await seedBookmarks(page, { folders: [{ title: "Big", bookmarks: many }] });
  await page.reload();

  await page.getByTitle("Browse these bookmarks").filter({ hasText: "Big" }).click();
  await expect(page.getByText("120 bookmarks", { exact: true })).toBeVisible();

  const rows = page.locator("a[target=_blank]");
  await expect(rows).toHaveCount(50);
  await page.getByRole("button", { name: "Show more (70 remaining)" }).click();
  await expect(rows).toHaveCount(100);
  await page.getByRole("button", { name: "Show more (20 remaining)" }).click();
  await expect(rows).toHaveCount(120);
  await expect(page.getByRole("button", { name: /Show more/ })).toHaveCount(0);
});

test("the Insights section is expanded by default and remembers being collapsed", async ({ openPopup }) => {
  const page = await openPopup();
  await seedBookmarks(page, { uncategorized: [{ title: "One", url: "https://example.com/1" }] });
  await page.reload();

  const details = page.locator("details");
  // The preference is saved asynchronously: reloading before that would lose it
  const saved = () => page.evaluate(async () => (await chrome.storage.local.get("insightsOpen")).insightsOpen);
  await expect(details).toHaveAttribute("open", "");

  await details.locator("summary").click();
  await expect(details).not.toHaveAttribute("open", "");
  await expect.poll(saved).toBe(false);
  await page.reload();
  await expect(page.locator("details")).not.toHaveAttribute("open", "");

  await page.locator("details summary").click();
  await expect.poll(saved).toBe(true);
  await page.reload();
  await expect(page.locator("details")).toHaveAttribute("open", "");
});

test("the side panel page has no duplicate title and keeps its actions in the tab row", async ({ context, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);

  await expect(page.locator("html")).toHaveClass(/sidepanel/);
  // The browser already shows the extension name above the panel
  await expect(page.getByRole("heading", { name: "Kupangai", level: 1 })).toBeHidden();
  await expect(page.locator("header.app-header")).toBeHidden();
  // Search and Settings are reachable from the tab row
  const tabRow = page.locator("nav");
  await expect(tabRow.getByRole("button", { name: /^Search bookmarks/ })).toBeVisible();
  await expect(tabRow.getByRole("button", { name: "Settings", exact: true })).toBeVisible();
});

test("the popup keeps its own header", async ({ openPopup }) => {
  const page = await openPopup();
  await expect(page.getByRole("heading", { name: "Kupangai", level: 1 })).toBeVisible();
});

test("first run: 'Open Settings' opens the options page, and saving a provider clears the prompt", async ({ context, openPopup, mock }) => {
  const page = await openPopup();
  const [options] = await Promise.all([
    context.waitForEvent("page"),
    page.getByRole("button", { name: "Open Settings" }).click(),
  ]);
  await options.waitForLoadState();
  expect(options.url()).toContain("options.html");

  await options.getByLabel("Base URL").fill(mock.baseUrl);
  await options.getByLabel("Model").fill("mock-model");
  await options.getByRole("button", { name: "Save", exact: true }).click();

  await expect(page.getByText("No AI provider configured yet")).toHaveCount(0);
});

test("cancelling a slow organize run returns to idle and applies nothing", async ({ openPopup, mock }) => {
  const page = await openPopup();
  await seedBookmarks(page, {
    uncategorized: [{ title: "Repo", url: "https://github.com/kupangai/kupangai" }],
  });
  await configureProvider(page, mock.baseUrl);
  await page.reload();

  mock.mode = "slow";
  mock.delayMs = 3000;
  await page.getByRole("button", { name: "Organize", exact: true }).click();
  await page.getByRole("button", { name: "Organize Uncategorized" }).click();
  await expect(page.getByText("AI is analyzing your bookmarks...")).toBeVisible();

  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("button", { name: "Organize Uncategorized" })).toBeVisible();

  // Wait past the slow response: it must not resurrect a preview or move anything
  await page.waitForTimeout(4000);
  await expect(page.getByRole("button", { name: /Apply/ })).toHaveCount(0);
  expect(await listBookmarks(page)).toEqual([{ title: "Repo", folder: "Bookmarks bar" }]);
});
