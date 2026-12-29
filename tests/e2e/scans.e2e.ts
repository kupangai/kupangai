import { test, expect, seedBookmarks } from "./fixtures";

test("health check finds the broken link and the dashboard reports it", async ({ openPopup, mock }) => {
  const page = await openPopup();
  await seedBookmarks(page, {
    uncategorized: [
      { title: "Working page", url: `${mock.origin}/site/ok` },
      { title: "Missing page", url: `${mock.origin}/site/missing` },
    ],
  });
  await page.reload();

  await page.getByRole("button", { name: "Health", exact: true }).click();
  await page.getByRole("button", { name: "Run Health Check" }).click();

  // The broken bookmark is listed with its HTTP status; the healthy one is not an issue
  await expect(page.getByText("Missing page")).toBeVisible();
  await expect(page.getByText("BROKEN (404)")).toBeVisible();
  await expect(page.getByText("Working page")).toHaveCount(0);

  // Summary tiles: 1 alive, 1 broken
  await expect(page.getByText("Alive", { exact: true }).locator("xpath=preceding-sibling::p[1]")).toHaveText("1");
  await expect(page.getByText("Broken", { exact: true }).first().locator("xpath=preceding-sibling::p[1]")).toHaveText("1");

  // And the dashboard now surfaces it in Needs attention
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  await expect(page.getByText("1 dead link found")).toBeVisible();
  await expect(page.getByText("Links haven't been checked yet")).toHaveCount(0);
});

test("duplicate scan finds an exact duplicate and the dashboard reports it", async ({ openPopup }) => {
  const page = await openPopup();
  await seedBookmarks(page, {
    uncategorized: [{ title: "Unique", url: "https://example.com/unique" }],
    folders: [
      { title: "A", bookmarks: [{ title: "Same page", url: "https://example.com/same" }] },
      { title: "B", bookmarks: [{ title: "Same page again", url: "https://example.com/same" }] },
    ],
  });
  await page.reload();

  await page.getByRole("button", { name: "Duplicates", exact: true }).click();
  await page.getByRole("button", { name: "Scan for Duplicates" }).click();

  await expect(page.getByRole("button", { name: "1 Exact" })).toBeVisible();
  // By checkbox: which of the two is tagged "Newest" depends on their creation timestamps
  await expect(page.getByRole("checkbox", { name: "Select Same page", exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Select Same page again" })).toBeVisible();
  await expect(page.getByText("Unique")).toHaveCount(0);

  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  await expect(page.getByText("1 group of duplicate bookmarks")).toBeVisible();
});

test("the Notes tab shows a running generation without asking to load bookmarks", async ({ openPopup }) => {
  const page = await openPopup();
  await seedBookmarks(page, { uncategorized: [{ title: "One", url: "https://example.com/1" }] });
  await page.evaluate(() =>
    chrome.storage.local.set({
      "notes-operation": { status: "running", progress: null, generatedCount: 0, error: null, startedAt: Date.now() },
    }),
  );
  await page.reload();

  await page.getByRole("button", { name: /^Notes/ }).click();
  await expect(page.getByText("One", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Load Bookmarks" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Back", exact: true })).toHaveCount(0);
});
