import { test, expect, seedBookmarks } from "./fixtures";

test("configure a provider in Settings: fetch models, test the connection, save", async ({ context, extensionId, mock, openPopup }) => {
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);

  await options.getByLabel("Base URL").fill(mock.baseUrl);
  await options.getByLabel("API Key").fill("secret-test-key");

  // The model field becomes a list once the models are fetched from the (mock) server
  await options.getByRole("button", { name: "Fetch", exact: true }).click();
  await expect(options.getByText("1 model available")).toBeVisible();
  await options.getByLabel("Model").selectOption("mock-model");

  await options.getByRole("button", { name: "Test Connection" }).click();
  await expect(options.getByText(/Connected\. Response:/)).toBeVisible();

  await options.getByRole("button", { name: "Save", exact: true }).click();

  await expect
    .poll(() => options.evaluate(async () => (await (globalThis as any).chrome.storage.local.get("providerConfig")).providerConfig))
    .toMatchObject({ baseUrl: mock.baseUrl, apiKey: "secret-test-key", model: "mock-model" });

  // The popup no longer asks for a provider
  const popup = await openPopup();
  await expect(popup.getByRole("heading", { name: "Needs attention" })).toBeVisible();
  await expect(popup.getByText("No AI provider configured yet")).toHaveCount(0);
});

test("Test Connection reports a failing provider", async ({ context, extensionId }) => {
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);

  // Nothing listens on this port, so the request must fail
  await options.getByLabel("Base URL").fill("http://127.0.0.1:9/v1");
  await options.getByLabel("Model").fill("whatever");
  await options.getByRole("button", { name: "Test Connection" }).click();

  await expect(options.getByText(/Connected\./)).toHaveCount(0);
  await expect(options.getByText(/Failed to fetch|NetworkError|ECONNREFUSED/i).first()).toBeVisible();
});

test("switching to French translates an open popup live, with correct plurals", async ({ context, extensionId, openPopup }) => {
  const popup = await openPopup();
  await seedBookmarks(popup, { folders: [{ title: "Empty" }] });
  await popup.reload();
  await expect(popup.getByRole("button", { name: "Dashboard", exact: true })).toBeVisible();
  await expect(popup.getByText("1 empty folder")).toBeVisible();

  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await options.locator("#language").selectOption("fr");

  // The popup updates without a reload
  await expect(popup.getByRole("button", { name: "Accueil", exact: true })).toBeVisible();
  await expect(popup.getByRole("button", { name: "Doublons", exact: true })).toBeVisible();
  await expect(popup.getByText("1 dossier vide")).toBeVisible();
  await expect(popup.getByRole("button", { name: "Dashboard", exact: true })).toHaveCount(0);

  // ...and back to English
  await options.locator("#language").selectOption("en");
  await expect(popup.getByRole("button", { name: "Dashboard", exact: true })).toBeVisible();
});

test("refusing site access explains why the health check can't run", async ({ openPopup }) => {
  const page = await openPopup();
  // E2E builds are granted access up front, so pretend the user said no
  const worker = page.context().serviceWorkers()[0]!;
  await worker.evaluate(() => {
    chrome.permissions.contains = (async () => false) as typeof chrome.permissions.contains;
  });
  await page.getByRole("button", { name: "Health", exact: true }).click();
  await page.getByRole("button", { name: /check/i }).first().click();
  await expect(page.getByText(/need permission to open your bookmarked sites/)).toBeVisible();
});
