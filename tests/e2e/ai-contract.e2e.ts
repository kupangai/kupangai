import { test, expect, seedBookmarks, configureProvider, listBookmarks, setLanguage, setOrganizationSettings } from "./fixtures";

const UNSORTED = [
  { title: "Repo", url: "https://github.com/kupangai/kupangai" },
  { title: "Article", url: "https://example.com/post" },
];

async function runOrganize(page: import("@playwright/test").Page, labels = { tab: "Organize", button: "Organize Uncategorized" }) {
  await page.getByRole("button", { name: labels.tab, exact: true }).click();
  await page.getByRole("button", { name: labels.button }).click();
}

test.describe("AI failures", () => {
  test("a provider error is surfaced, nothing moves, and a retry succeeds", async ({ openPopup, mock }) => {
    const page = await openPopup();
    await seedBookmarks(page, { uncategorized: UNSORTED });
    await configureProvider(page, mock.baseUrl);
    await page.reload();

    mock.mode = "http500";
    await runOrganize(page);
    await expect(page.getByText(/500/)).toBeVisible();
    // No bookmark was touched
    expect(await listBookmarks(page)).toEqual(
      expect.arrayContaining([{ title: "Repo", folder: "Bookmarks bar" }, { title: "Article", folder: "Bookmarks bar" }]),
    );

    // The dashboard flags the failure
    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
    await expect(page.getByText("The last AI request failed")).toBeVisible();

    // The provider recovers; the same action now works
    mock.mode = "ok";
    await page.getByRole("button", { name: "Organize", exact: true }).click();
    await page.getByRole("button", { name: "Organize Uncategorized" }).click();
    await page.getByRole("button", { name: /Apply 2 moves/ }).click();
    await expect
      .poll(async () => listBookmarks(page))
      .toEqual(expect.arrayContaining([{ title: "Repo", folder: "Development" }]));

    await page.getByRole("button", { name: "Dashboard", exact: true }).click();
    await expect(page.getByText("The last AI request failed")).toHaveCount(0);
  });

  test("a non-JSON answer is rejected with a clear error and moves nothing", async ({ openPopup, mock }) => {
    const page = await openPopup();
    await seedBookmarks(page, { uncategorized: UNSORTED });
    await configureProvider(page, mock.baseUrl);
    await page.reload();

    mock.mode = "garbage";
    await runOrganize(page);
    await expect(page.getByText(/did not contain valid JSON/)).toBeVisible();
    expect((await listBookmarks(page)).filter((b) => b.folder === "Bookmarks bar")).toHaveLength(2);
  });
});

test.describe("what the AI is asked", () => {
  test("existing folders are offered to the model", async ({ openPopup, mock }) => {
    const page = await openPopup();
    await seedBookmarks(page, {
      uncategorized: UNSORTED,
      folders: [{ title: "Development", bookmarks: [{ title: "Old", url: "https://github.com/old" }] }],
    });
    await configureProvider(page, mock.baseUrl);
    await page.reload();

    await runOrganize(page);
    await expect(page.getByRole("button", { name: /Apply/ })).toBeVisible();

    const [system, user] = mock.requests[0]!.messages;
    expect(system!.content).toContain("EXISTING FOLDERS");
    expect(system!.content).toMatch(/-\s.*Development/);
    // Only the uncategorized bookmarks are sent, not the ones already filed
    expect(user!.content).toContain("github.com/kupangai/kupangai");
    expect(user!.content).not.toContain("github.com/old");
  });

  test("with new folders disallowed, the prompt restricts the model to existing ones", async ({ openPopup, mock }) => {
    const page = await openPopup();
    await seedBookmarks(page, { uncategorized: UNSORTED, folders: [{ title: "Development" }] });
    await configureProvider(page, mock.baseUrl);
    await setOrganizationSettings(page, { allowNewFolders: false });
    await page.reload();

    await runOrganize(page);
    await expect(page.getByRole("button", { name: /Apply/ })).toBeVisible();

    const system = mock.requests[0]!.messages[0]!.content;
    expect(system).toContain("MUST only use the existing folders");
    expect(system).toContain('use "Unsorted"');
    expect(system).not.toContain("You may suggest new folder names");
  });

  test("new folders are allowed by default", async ({ openPopup, mock }) => {
    const page = await openPopup();
    await seedBookmarks(page, { uncategorized: UNSORTED });
    await configureProvider(page, mock.baseUrl);
    await page.reload();

    await runOrganize(page);
    await expect(page.getByRole("button", { name: /Apply/ })).toBeVisible();
    expect(mock.requests[0]!.messages[0]!.content).toContain("You may suggest new folder names");
  });
});

test.describe("output language", () => {
  const FRENCH = { tab: "Organiser", button: "Organiser les favoris non classés" };

  test("the model is told to use the UI language for new folder names", async ({ openPopup, mock }) => {
    const page = await openPopup();
    await seedBookmarks(page, { uncategorized: UNSORTED });
    await configureProvider(page, mock.baseUrl);
    await setLanguage(page, "fr");
    await page.reload();

    await runOrganize(page, FRENCH);
    await expect(page.getByRole("button", { name: /Appliquer/ })).toBeVisible();
    expect(mock.requests[0]!.messages[0]!.content).toContain("write them in French");
  });

  test("it asks the model to follow the language of the existing folders first", async ({ openPopup, mock }) => {
    const page = await openPopup();
    await seedBookmarks(page, {
      uncategorized: UNSORTED,
      folders: [{ title: "Projects", bookmarks: [{ title: "P", url: "https://example.com/p" }] }],
    });
    await configureProvider(page, mock.baseUrl);
    await setLanguage(page, "fr");
    await page.reload();

    await runOrganize(page, FRENCH);
    await expect(page.getByRole("button", { name: /Appliquer/ })).toBeVisible();

    const system = mock.requests[0]!.messages[0]!.content;
    // The UI is French but the user's folders are English: the rule defers to the folders
    expect(system).toContain("same language as the EXISTING FOLDERS");
    expect(system).toMatch(/-\s.*Projects/);
  });

  test("English is used when the UI is English", async ({ openPopup, mock }) => {
    const page = await openPopup();
    await seedBookmarks(page, { uncategorized: UNSORTED });
    await configureProvider(page, mock.baseUrl);
    await setLanguage(page, "en");
    await page.reload();

    await runOrganize(page);
    await expect(page.getByRole("button", { name: /Apply/ })).toBeVisible();
    expect(mock.requests[0]!.messages[0]!.content).toContain("write them in English");
  });
});
