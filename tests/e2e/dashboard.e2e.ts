import { test, expect, seedBookmarks, configureProvider, listBookmarks } from "./fixtures";

test("popup opens and asks for an AI provider when none is configured", async ({ openPopup }) => {
  const page = await openPopup();
  await expect(page.getByText("No AI provider configured yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Open Settings" })).toBeVisible();
});

test("dashboard counts and Needs attention match the seeded bookmarks", async ({ openPopup, mock }) => {
  const page = await openPopup();
  await seedBookmarks(page, {
    uncategorized: [
      { title: "One", url: "https://github.com/a" },
      { title: "Two", url: "https://example.com/b" },
      { title: "Three", url: "https://example.org/c" },
    ],
    folders: [{ title: "Empty" }, { title: "Dev", bookmarks: [{ title: "Four", url: "https://github.com/d" }] }],
  });
  await configureProvider(page, mock.baseUrl);
  // The dashboard refreshes on bookmark events, but reload to be deterministic
  await page.reload();

  await expect(page.getByText("3 bookmarks aren't in a folder")).toBeVisible();
  await expect(page.getByText("1 empty folder")).toBeVisible();
  // Scans haven't run yet, so the hints are shown
  await expect(page.getByText("Links haven't been checked yet")).toBeVisible();
  await expect(page.getByText("No duplicate scan yet")).toBeVisible();
  expect(await listBookmarks(page)).toHaveLength(4);
});

test("organize uncategorized: preview, apply, and the bookmarks actually move", async ({ openPopup, mock }) => {
  const page = await openPopup();
  await seedBookmarks(page, {
    uncategorized: [
      { title: "Repo", url: "https://github.com/kupangai/kupangai" },
      { title: "Article", url: "https://example.com/post" },
    ],
  });
  await configureProvider(page, mock.baseUrl);
  await page.reload();

  await page.getByRole("button", { name: "Organize", exact: true }).click();
  await page.getByRole("button", { name: "Organize Uncategorized" }).click();

  const apply = page.getByRole("button", { name: /Apply 2 moves/ });
  await expect(apply).toBeVisible();
  await apply.click();

  await expect
    .poll(async () => listBookmarks(page))
    .toEqual(
      expect.arrayContaining([
        { title: "Repo", folder: "Development" },
        { title: "Article", folder: "Reading" },
      ]),
    );
  // The AI was actually consulted
  expect(mock.requests.length).toBeGreaterThan(0);
});
