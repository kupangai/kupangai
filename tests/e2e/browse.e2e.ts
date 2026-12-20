import { test, expect, seedBookmarks, listBookmarks } from "./fixtures";

const DEV = [
  { title: "Dev one", url: "https://example.com/1" },
  { title: "Dev two", url: "https://example.com/2" },
  { title: "Dev three", url: "https://example.com/3" },
];

async function openDevBrowse(page: import("@playwright/test").Page) {
  // Insights is expanded by default; drill into the "Dev" folder
  await page.getByTitle("Browse these bookmarks").filter({ hasText: "Dev" }).click();
  await expect(page.getByRole("heading", { name: "Bookmarks bar/Dev" })).toBeVisible();
}

test("Insights drill-down lists a folder's bookmarks and can delete a selection", async ({ openPopup }) => {
  const page = await openPopup();
  await seedBookmarks(page, { folders: [{ title: "Dev", bookmarks: DEV }] });
  await page.reload();
  await openDevBrowse(page);

  await expect(page.getByText("3 bookmarks", { exact: true })).toBeVisible();
  for (const b of DEV) await expect(page.getByText(b.title)).toBeVisible();

  // checkbox 0 is "select all"; select the first bookmark row
  await page.getByRole("checkbox").nth(1).check();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click(); // confirm

  await expect(page.getByText("2 bookmarks", { exact: true })).toBeVisible();
  expect(await listBookmarks(page)).toHaveLength(2);
});

test("Browse can move the selection to another folder", async ({ openPopup }) => {
  const page = await openPopup();
  await seedBookmarks(page, {
    folders: [{ title: "Dev", bookmarks: DEV }, { title: "Archive" }],
  });
  await page.reload();
  await openDevBrowse(page);

  await page.getByRole("checkbox").first().check(); // select all
  await page.getByRole("combobox").filter({ hasText: "Move to…" }).selectOption({ label: "Bookmarks bar/Archive" });
  await page.getByRole("button", { name: "Move", exact: true }).click();

  await expect(page.getByText("No bookmarks match")).toBeVisible();
  const moved = (await listBookmarks(page)).filter((b) => b.folder === "Archive");
  expect(moved.map((b) => b.title).sort()).toEqual(DEV.map((b) => b.title).sort());
});

test("the Browse view is restored when the popup is reopened", async ({ openPopup, context }) => {
  const page = await openPopup();
  await seedBookmarks(page, { folders: [{ title: "Dev", bookmarks: DEV }] });
  await page.reload();
  await openDevBrowse(page);

  // Simulate closing and reopening the popup (e.g. after clicking a bookmark link)
  const url = page.url();
  await page.close();
  const reopened = await context.newPage();
  await reopened.goto(url);

  await expect(reopened.getByRole("heading", { name: "Bookmarks bar/Dev" })).toBeVisible();
  await reopened.getByRole("button", { name: /Back/ }).click();
  await expect(reopened.getByText("Needs attention")).toBeVisible();
});
