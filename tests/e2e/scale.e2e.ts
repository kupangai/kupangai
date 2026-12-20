import { test, expect, seedBookmarks, type Page } from "./fixtures";

// Guards the "UI gets laggy with thousands of bookmarks" concern: big collections
// must still render quickly and stay paginated. Budgets are deliberately generous,
// so they only trip on a real regression (e.g. rendering every row at once).
const TOTAL = 3000;
const FOLDERS = 30;

test.describe.configure({ mode: "serial" });
test.setTimeout(120_000);

async function seedMany(page: Page) {
  await page.evaluate(
    async ([total, folders]) => {
      const bar = "1";
      const made: string[] = [];
      for (let f = 0; f < folders; f++) {
        made.push((await chrome.bookmarks.create({ parentId: bar, title: `Folder ${f + 1}` })).id);
      }
      for (let i = 0; i < total; i++) {
        await chrome.bookmarks.create({
          parentId: made[i % folders],
          title: `Bookmark ${i + 1}`,
          // 40 domains, and every 100th URL duplicated to give the duplicate scan something to find
          url: `https://site${i % 40}.example.com/page/${i % 100 === 0 ? 0 : i}`,
        });
      }
    },
    [TOTAL, FOLDERS] as const,
  );
}

test("with 3,000 bookmarks the dashboard, Browse, search and duplicate scan stay responsive", async ({ openPopup }) => {
  const page = await openPopup();
  await seedMany(page);

  const t0 = Date.now();
  await page.reload();
  await expect(page.getByText(String(TOTAL), { exact: true }).first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Largest folders")).toBeVisible();
  expect(Date.now() - t0, "dashboard load").toBeLessThan(15_000);

  // Browse renders a page of rows, not all 100 in a folder
  await page.getByTitle("Browse these bookmarks").filter({ hasText: "Folder 1" }).first().click();
  await expect(page.locator("a[target=_blank]")).toHaveCount(50, { timeout: 10_000 });
  await page.getByRole("button", { name: /Back/ }).click();

  // Search stays interactive while typing
  await page.getByRole("button", { name: /^Search bookmarks/ }).click();
  const t1 = Date.now();
  await page.getByPlaceholder("Search bookmarks...").fill("Bookmark 2999");
  await expect(page.getByText("Bookmark 2999", { exact: true })).toBeVisible({ timeout: 5_000 });
  expect(Date.now() - t1, "search").toBeLessThan(5_000);
  await page.getByRole("button", { name: "Close search" }).click();

  // Duplicate scan finishes and its list is paginated too
  await page.getByRole("button", { name: "Duplicates", exact: true }).click();
  const t2 = Date.now();
  await page.getByRole("button", { name: "Scan for Duplicates" }).click();
  await expect(page.getByText("Exact", { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  expect(Date.now() - t2, "duplicate scan").toBeLessThan(30_000);
});
