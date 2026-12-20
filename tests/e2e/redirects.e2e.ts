import { test, expect, seedBookmarks } from "./fixtures";

test("a redirecting link is reported as a redirect, not as alive", async ({ openPopup, mock }) => {
  const page = await openPopup();
  await seedBookmarks(page, {
    uncategorized: [
      { title: "Working page", url: `${mock.origin}/site/ok` },
      { title: "Moved page", url: `${mock.origin}/site/redirect` },
    ],
  });
  await page.reload();

  await page.getByRole("button", { name: "Health", exact: true }).click();
  await page.getByRole("button", { name: "Run Health Check" }).click();

  await expect(page.getByText("Moved page")).toBeVisible();
  await expect(page.getByText("REDIRECT", { exact: true })).toBeVisible();
  await expect(page.getByText("Redirect", { exact: true }).locator("xpath=preceding-sibling::p[1]")).toHaveText("1");
  await expect(page.getByText("Alive", { exact: true }).locator("xpath=preceding-sibling::p[1]")).toHaveText("1");
});
