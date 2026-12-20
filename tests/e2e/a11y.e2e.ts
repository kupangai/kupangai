import AxeBuilder from "@axe-core/playwright";
import { test, expect, seedBookmarks, configureProvider, grantPro, type Page } from "./fixtures";

/** Serious and critical WCAG A/AA problems, formatted so a failure says what and where. */
async function violations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.impact}): ${v.help}\n${v.nodes.slice(0, 5).map((n) => `    ${n.target.join(" ")}  ${n.any[0]?.message ?? ""}\n      ${n.html.slice(0, 110)}`).join("\n")}`);
}

const SCHEMES = ["light", "dark"] as const;

for (const scheme of SCHEMES) {
  test.describe(`${scheme} mode`, () => {
    test.beforeEach(async ({ context }) => {
      for (const p of context.pages()) await p.emulateMedia({ colorScheme: scheme });
    });

    test("popup: dashboard, with data", async ({ openPopup, mock }) => {
      const page = await openPopup();
      await page.emulateMedia({ colorScheme: scheme });
      await seedBookmarks(page, {
        uncategorized: [{ title: "One", url: "https://github.com/a" }],
        folders: [{ title: "Empty" }, { title: "Dev", bookmarks: [{ title: "Two", url: "https://example.com/2" }] }],
      });
      await configureProvider(page, mock.baseUrl);
      await page.reload();
      await expect(page.getByText("Needs attention")).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });

    test("popup: first run (no provider) and the Pro notice", async ({ openPopup }) => {
      const page = await openPopup();
      await page.emulateMedia({ colorScheme: scheme });
      await expect(page.getByText("No AI provider configured yet")).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });

    for (const tab of ["Organize", "Health", "Duplicates", "Notes", "Tags"]) {
      test(`popup: ${tab} tab`, async ({ openPopup, mock }) => {
        const page = await openPopup();
        await page.emulateMedia({ colorScheme: scheme });
        await grantPro(page);
        await configureProvider(page, mock.baseUrl);
        await page.reload();
        await page.getByRole("button", { name: tab, exact: true }).click();
        await expect(page.getByRole("button", { name: tab, exact: true })).toBeVisible();
        expect(await violations(page)).toEqual([]);
      });
    }

    test("popup: Browse view", async ({ openPopup }) => {
      const page = await openPopup();
      await page.emulateMedia({ colorScheme: scheme });
      await seedBookmarks(page, {
        folders: [{ title: "Dev", bookmarks: [{ title: "Two", url: "https://example.com/2" }, { title: "Three", url: "https://example.com/3" }] }],
      });
      await page.reload();
      await page.getByTitle("Browse these bookmarks").filter({ hasText: "Dev" }).click();
      await page.getByRole("checkbox").nth(1).check();
      expect(await violations(page)).toEqual([]);
    });

    test("side panel page", async ({ context, extensionId }) => {
      const page = await context.newPage();
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
      await expect(page.getByText("Overview")).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });

    test("settings page", async ({ context, extensionId }) => {
      const page = await context.newPage();
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(`chrome-extension://${extensionId}/options.html`);
      await expect(page.getByLabel("Base URL")).toBeVisible();
      expect(await violations(page)).toEqual([]);
    });
  });
}
