import { test, expect, seedBookmarks, listFolders, listBookmarks } from "./fixtures";

test("clean up empty folders: confirm bar, then the folder is really removed", async ({ openPopup }) => {
  const page = await openPopup();
  await seedBookmarks(page, {
    folders: [{ title: "Empty" }, { title: "Keep", bookmarks: [{ title: "Stay", url: "https://example.com/stay" }] }],
  });
  await page.reload();

  await page.getByRole("button", { name: /1 empty folder/ }).click();
  await expect(page.getByText("Remove all empty bookmark folders?")).toBeVisible();
  // Cancelling must not delete anything
  await page.getByRole("button", { name: "Cancel" }).click();
  expect((await listFolders(page)).map((f) => f.title).sort()).toEqual(["Empty", "Keep"]);

  await page.getByRole("button", { name: /1 empty folder/ }).click();
  await page.getByRole("button", { name: "Remove", exact: true }).click();

  await expect.poll(async () => (await listFolders(page)).map((f) => f.title)).toEqual(["Keep"]);
  // Bookmarks are untouched
  expect(await listBookmarks(page)).toEqual([{ title: "Stay", folder: "Keep" }]);
  // The row is gone and nothing else needs doing
  await expect(page.getByRole("button", { name: /empty folder/ })).toHaveCount(0);
});

test("merge duplicate folders moves every bookmark into one folder", async ({ openPopup }) => {
  const page = await openPopup();
  await seedBookmarks(page, {
    folders: [
      { title: "Same", bookmarks: [{ title: "First", url: "https://example.com/1" }] },
      { title: "Same", bookmarks: [{ title: "Second", url: "https://example.com/2" }] },
    ],
  });
  await page.reload();

  await page.getByRole("button", { name: /1 duplicate folder can be merged/ }).click();
  await expect(page.getByText("Merge duplicate folders?")).toBeVisible();
  await page.getByRole("button", { name: "Merge", exact: true }).click();

  await expect
    .poll(async () => (await listFolders(page)).map((f) => ({ title: f.title, bookmarks: f.bookmarks.sort() })))
    .toEqual([{ title: "Same", bookmarks: ["First", "Second"] }]);
});

test("delete all duplicates keeps exactly one bookmark per group", async ({ openPopup }) => {
  const page = await openPopup();
  await seedBookmarks(page, {
    uncategorized: [{ title: "Unique", url: "https://example.com/unique" }],
    folders: [
      { title: "A", bookmarks: [{ title: "Copy A", url: "https://example.com/same" }] },
      { title: "B", bookmarks: [{ title: "Copy B", url: "https://example.com/same" }] },
      { title: "C", bookmarks: [{ title: "Copy C", url: "https://example.com/same" }] },
    ],
  });
  await page.reload();

  await page.getByRole("button", { name: "Duplicates", exact: true }).click();
  await page.getByRole("button", { name: "Scan for Duplicates" }).click();
  await page.getByRole("button", { name: /Delete All Duplicates/ }).click();
  await expect(page.getByText(/Delete 2 duplicate bookmarks across 1 group/)).toBeVisible();
  await page.getByRole("button", { name: "Delete All", exact: true }).click();

  await expect
    .poll(async () => (await listBookmarks(page)).filter((b) => b.title.startsWith("Copy")).length)
    .toBe(1);
  expect((await listBookmarks(page)).some((b) => b.title === "Unique")).toBe(true);
});

test("filtering on Exact only deletes identical URLs", async ({ openPopup }) => {
  const page = await openPopup();
  await seedBookmarks(page, {
    folders: [
      { title: "A", bookmarks: [{ title: "Copy A", url: "https://example.com/#/one" }] },
      { title: "B", bookmarks: [{ title: "Copy B", url: "https://example.com/#/one" }] },
      { title: "C", bookmarks: [{ title: "Route two", url: "https://example.com/#/two" }] },
    ],
  });
  await page.reload();

  await page.getByRole("button", { name: "Duplicates", exact: true }).click();
  await page.getByRole("button", { name: "Scan for Duplicates" }).click();
  await page.getByRole("button", { name: "1 Exact" }).click();
  await expect(page.getByText("Route two")).toHaveCount(0);
  await page.getByRole("button", { name: /Delete Exact duplicates/ }).click();
  await page.getByRole("button", { name: "Delete All", exact: true }).click();

  await expect.poll(async () => (await listBookmarks(page)).length).toBe(2);
  expect((await listBookmarks(page)).some((b) => b.title === "Route two")).toBe(true);
});
