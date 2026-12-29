import {
  test, expect, seedBookmarks, configureProvider, listBookmarks, grantPro, setOrganizationSettings,
  VALID_LICENSE_KEY, type Page,
} from "./fixtures";

const REPOS = [
  { title: "Repo", url: "https://github.com/kupangai/kupangai" },
  { title: "Article", url: "https://example.com/post" },
];

async function sendMessage(page: Page, message: object) {
  return page.evaluate((m) => chrome.runtime.sendMessage(m), message);
}

test.describe("without a license", () => {
  test("Pro features are visibly locked and do nothing when clicked", async ({ openPopup, mock }) => {
    const page = await openPopup();
    await seedBookmarks(page, { uncategorized: REPOS });
    await configureProvider(page, mock.baseUrl);
    await page.reload();

    // Dashboard: the notice and the support button
    await expect(page.getByText(/Pro unlocks auto-organize/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Support development" }).first()).toHaveAttribute("href", "https://kupang.ai");
    // PRO badges on the gated tabs
    await expect(page.getByRole("button", { name: "Notes PRO" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Tags PRO" })).toBeVisible();

    // Re-organize all looks disabled and does not start anything
    await page.getByRole("button", { name: "Organize", exact: true }).click();
    const all = page.getByRole("button", { name: /Re-organize All/ });
    await expect(all).toHaveAttribute("aria-disabled", "true");
    // Playwright won't click an aria-disabled button, so force it: it must still do nothing
    await all.click({ force: true });
    await page.waitForTimeout(500);
    expect(mock.requests).toHaveLength(0);
    await expect(page.getByText("AI is analyzing your bookmarks...")).toHaveCount(0);
  });

  test("the background refuses premium actions even if the UI is bypassed", async ({ openPopup }) => {
    const page = await openPopup();
    const res = (await sendMessage(page, { type: "export-health", format: "csv" })) as { ok: boolean; error?: string };
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/Pro|premium|license/i);
  });

  test("auto-organize does nothing for unlicensed users", async ({ openPopup, mock }) => {
    const page = await openPopup();
    await configureProvider(page, mock.baseUrl);
    await setOrganizationSettings(page, { autoOrganize: true });
    await page.evaluate(() => chrome.bookmarks.create({ parentId: "1", title: "Auto repo", url: "https://github.com/x/y" }));
    await page.waitForTimeout(1500);
    expect(await listBookmarks(page)).toEqual([{ title: "Auto repo", folder: "Bookmarks bar" }]);
    expect(mock.requests).toHaveLength(0);
  });
});

test.describe("activating a license", () => {
  test("an invalid key is rejected, a valid one unlocks the popup, and removing it locks it again", async ({ context, extensionId, mock, openPopup }) => {
    const popup = await openPopup();
    await expect(popup.getByText(/Pro unlocks auto-organize/)).toBeVisible();

    const options = await context.newPage();
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    const field = options.getByPlaceholder("Enter your license key");

    await field.fill("WRONG-KEY");
    await options.getByRole("button", { name: "Activate" }).click();
    await expect(options.getByText(/Validation failed \(404\)/)).toBeVisible();
    await expect(popup.getByText(/Pro unlocks auto-organize/)).toBeVisible();

    await field.fill(VALID_LICENSE_KEY);
    await options.getByRole("button", { name: "Activate" }).click();
    await expect(options.getByText("License activated!")).toBeVisible();
    // The organization ID baked into the build is sent along with the key
    expect(mock.licenseRequests).toContainEqual({ key: VALID_LICENSE_KEY, organization_id: "e2e-org" });

    // The already open popup unlocks live
    await expect(popup.getByText(/Pro unlocks auto-organize/)).toHaveCount(0);
    await expect(popup.getByRole("button", { name: "Notes", exact: true })).toBeVisible();

    await options.getByRole("button", { name: "Remove", exact: true }).click();
    await expect(popup.getByText(/Pro unlocks auto-organize/)).toBeVisible();
  });
});

test.describe("with a license", () => {
  test("Re-organize all is available and runs", async ({ openPopup, mock }) => {
    const page = await openPopup();
    await grantPro(page);
    await seedBookmarks(page, {
      uncategorized: [REPOS[0]!],
      folders: [{ title: "Misc", bookmarks: [{ title: "Filed", url: "https://example.com/filed" }] }],
    });
    await configureProvider(page, mock.baseUrl);
    await page.reload();

    await page.getByRole("button", { name: "Organize", exact: true }).click();
    const all = page.getByRole("button", { name: /Re-organize All/ });
    await expect(all).not.toHaveAttribute("aria-disabled", "true");
    await all.click();
    // Every bookmark, including the one already filed, is sent to the model
    await expect(page.getByRole("button", { name: /Apply/ })).toBeVisible();
    expect(mock.requests[0]!.messages[1]!.content).toContain("example.com/filed");
  });

  test("AI notes: generate, show, and regenerate all after confirming", async ({ openPopup, mock }) => {
    const page = await openPopup();
    await grantPro(page);
    await seedBookmarks(page, { uncategorized: REPOS });
    await configureProvider(page, mock.baseUrl);
    await page.reload();

    await page.getByRole("button", { name: "Notes", exact: true }).click();
    await page.getByRole("button", { name: "Load Bookmarks" }).click();
    await page.getByRole("button", { name: "Generate (2)" }).click();
    await expect(page.getByText("Generated notes for 2 bookmarks")).toBeVisible();
    await expect(page.getByText("Note for Repo")).toBeVisible();

    const before = mock.requests.length;
    await page.getByRole("button", { name: "Regenerate all" }).click();
    await expect(page.getByText(/Regenerate notes for all 2 bookmarks\?/)).toBeVisible();
    // Cancelling must not call the model
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    expect(mock.requests.length).toBe(before);

    await page.getByRole("button", { name: "Regenerate all" }).click();
    await page.getByRole("button", { name: "Regenerate", exact: true }).click();
    await expect.poll(() => mock.requests.length).toBeGreaterThan(before);
  });

  test("AI tags: generate and list the tag with its count", async ({ openPopup, mock }) => {
    const page = await openPopup();
    await grantPro(page);
    await seedBookmarks(page, { uncategorized: REPOS });
    await configureProvider(page, mock.baseUrl);
    await page.reload();

    await page.getByRole("button", { name: "Tags", exact: true }).click();
    await page.getByRole("button", { name: "AI Generate" }).click();
    await expect(page.getByText("Generated tags for 2 bookmarks")).toBeVisible();
    await expect(page.getByText("mock-tag").first()).toBeVisible();

    // Removing a tag asks first, and never deletes the bookmark
    await page.getByRole("button", { name: "mock-tag" }).click();
    const remove = page.getByRole("button", { name: "Remove tag", exact: true });
    await expect(remove).toHaveCount(2);
    await remove.first().click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(remove).toHaveCount(2);
    await remove.first().click();
    // The confirm button comes right after the row it belongs to
    await remove.nth(1).click();
    await expect(remove).toHaveCount(1);
    expect(await listBookmarks(page)).toHaveLength(2);
  });

  test("exports contain every bookmark with the documented columns", async ({ openPopup, mock }) => {
    const page = await openPopup();
    await grantPro(page);
    await seedBookmarks(page, {
      uncategorized: [
        { title: "Working page", url: `${mock.origin}/site/ok` },
        { title: "Missing, with comma", url: `${mock.origin}/site/missing` },
      ],
    });

    const csv = (await sendMessage(page, { type: "export-health", format: "csv" })) as { ok: boolean; data: { content: string; filename: string } };
    expect(csv.ok).toBe(true);
    expect(csv.data.filename).toBe("bookmark-health.csv");
    const lines = csv.data.content.split("\n");
    expect(lines[0]).toBe("Title,URL,Folder,Status,HTTP Status,Error");
    expect(lines).toHaveLength(3);
    // Commas inside a field are quoted, not split
    expect(csv.data.content).toContain('"Missing, with comma"');
    expect(csv.data.content).toMatch(/"broken","404"/);

    const json = (await sendMessage(page, { type: "export-health", format: "json" })) as { data: { content: string; filename: string } };
    const rows = JSON.parse(json.data.content) as { title: string; status: string; httpStatus: number | null }[];
    expect(json.data.filename).toBe("bookmark-health.json");
    expect(rows.map((r) => [r.title, r.status])).toEqual(
      expect.arrayContaining([["Working page", "alive"], ["Missing, with comma", "broken"]]),
    );
  });

  test("auto-organize files a new bookmark and shows up in the Insights", async ({ openPopup, mock }) => {
    const page = await openPopup();
    await grantPro(page);
    await configureProvider(page, mock.baseUrl);
    await setOrganizationSettings(page, { autoOrganize: true });
    await page.reload();

    await page.evaluate(() => chrome.bookmarks.create({ parentId: "1", title: "Auto repo", url: "https://github.com/x/y" }));
    await expect.poll(async () => listBookmarks(page)).toEqual([{ title: "Auto repo", folder: "Development" }]);

    // Surfaced in Insights, and browsable
    await expect(page.getByText("1 bookmark auto-organized in the last 7 days")).toBeVisible();
    await page.getByRole("button", { name: /1 bookmark auto-organized/ }).click();
    await expect(page.getByRole("heading", { name: "Auto-organized in the last 7 days" })).toBeVisible();
    await expect(page.getByText("Auto repo")).toBeVisible();
  });
});
