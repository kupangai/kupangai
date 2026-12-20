import path from "node:path";
import { test as base, chromium, expect, type BrowserContext, type Page } from "@playwright/test";
import { startMockServer, type MockServer } from "./mock-server";

const EXTENSION_PATH = path.resolve(import.meta.dirname, "../../.output/chrome-mv3");

interface Fixtures {
  context: BrowserContext;
  extensionId: string;
  mock: MockServer;
  /** Opens the extension popup as a normal tab (E2E can't drive the real toolbar popup). */
  openPopup: () => Promise<Page>;
}

export const test = base.extend<Fixtures>({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium", // new headless mode, which supports extensions
      args: [
        `--disable-extensions-except=${EXTENSION_PATH}`,
        `--load-extension=${EXTENSION_PATH}`,
      ],
    });
    await use(context);
    await context.close();
  },

  extensionId: async ({ context }, use) => {
    let [worker] = context.serviceWorkers();
    worker ??= await context.waitForEvent("serviceworker");
    await use(new URL(worker.url()).host);
  },

  mock: async ({}, use) => {
    const mock = await startMockServer();
    await use(mock);
    await mock.close();
  },

  openPopup: async ({ context, extensionId }, use) => {
    await use(async () => {
      const page = await context.newPage();
      await page.goto(`chrome-extension://${extensionId}/popup.html`);
      return page;
    });
  },
});

export { expect };

// --- Helpers that run inside the extension page (they use the chrome.* APIs directly) ---

// The callbacks passed to page.evaluate run in the browser, where `chrome` exists.
// Node-side type-checking doesn't know it, so declare it loosely.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const chrome: any;
interface TreeNode {
  title: string;
  url?: string;
  children?: TreeNode[];
}

export interface SeedSpec {
  /** Bookmarks placed directly in the Bookmarks bar, i.e. "uncategorized" */
  uncategorized?: { title: string; url: string }[];
  /** Folders, optionally with bookmarks inside */
  folders?: { title: string; bookmarks?: { title: string; url: string }[] }[];
}

export async function seedBookmarks(page: Page, spec: SeedSpec): Promise<void> {
  await page.evaluate(async (s) => {
    const bar = "1"; // Bookmarks bar in Chromium
    for (const b of s.uncategorized ?? []) {
      await chrome.bookmarks.create({ parentId: bar, title: b.title, url: b.url });
    }
    for (const f of s.folders ?? []) {
      const folder = await chrome.bookmarks.create({ parentId: bar, title: f.title });
      for (const b of f.bookmarks ?? []) {
        await chrome.bookmarks.create({ parentId: folder.id, title: b.title, url: b.url });
      }
    }
  }, spec);
}

/** Configure an OpenAI-compatible provider pointing at the mock server. */
export async function configureProvider(page: Page, baseUrl: string): Promise<void> {
  await page.evaluate(async (url) => {
    // WXT's "local:providerConfig" is stored under "providerConfig" in storage.local
    await chrome.storage.local.set({
      providerConfig: { type: "openai-compatible", baseUrl: url, apiKey: "test", model: "mock-model" },
    });
  }, baseUrl);
}

/** Every bookmark as { title, folder } where folder is its direct parent's title. */
export async function listBookmarks(page: Page): Promise<{ title: string; folder: string }[]> {
  return page.evaluate(async () => {
    const out: { title: string; folder: string }[] = [];
    const walk = (nodes: TreeNode[], parent: string) => {
      for (const n of nodes) {
        if (n.url) out.push({ title: n.title, folder: parent });
        if (n.children) walk(n.children, n.title);
      }
    };
    walk(await chrome.bookmarks.getTree(), "");
    return out;
  });
}
