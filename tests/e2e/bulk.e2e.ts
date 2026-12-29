import { test, expect, seedBookmarks, listBookmarks } from "./fixtures";

test("health results can be filtered, and only the matching selection is deleted", async ({ openPopup, mock }) => {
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

  await page.getByRole("button", { name: "Alive (1)" }).click();
  await expect(page.getByText("Working page")).toBeVisible();
  await expect(page.getByText("Missing one")).toHaveCount(0);

  await page.getByRole("button", { name: "Broken (2)" }).click();
  await page.getByRole("checkbox", { name: "Select all (2)" }).check();
  await expect(page.getByText("2 selected")).toBeVisible();
  await page.getByRole("button", { name: "Unselect all" }).click();
  await expect(page.getByText("2 selected")).toHaveCount(0);

  // Select both, then hide one behind the text filter: it must survive
  await page.getByRole("checkbox", { name: "Select all (2)" }).check();
  await page.getByRole("searchbox").fill("two");
  await expect(page.getByText("1 selected")).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).first().click();
  const bar = page.getByText("Delete 1 bookmark? This cannot be undone.").locator("xpath=..");
  await bar.getByRole("button", { name: "Delete", exact: true }).click();

  await expect
    .poll(async () => (await listBookmarks(page)).map((b) => b.title).sort())
    .toEqual(["Missing one", "Working page"]);
});

test("deleting every copy of a duplicate is called out before it happens", async ({ openPopup }) => {
  const page = await openPopup();
  await seedBookmarks(page, {
    folders: [
      { title: "A", bookmarks: [{ title: "Same page", url: "https://example.com/same" }] },
      { title: "B", bookmarks: [{ title: "Same page again", url: "https://example.com/same" }] },
    ],
  });
  await page.reload();
  await page.getByRole("button", { name: "Duplicates", exact: true }).click();
  await page.getByRole("button", { name: "Scan for Duplicates" }).click();

  await page.getByRole("checkbox", { name: "Select all (2)" }).check();
  await page.getByRole("button", { name: "Delete", exact: true }).first().click();
  await expect(page.getByText("Delete 2 bookmarks? No copy will be left in 1 group.")).toBeVisible();
});
