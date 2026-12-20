import fs from "node:fs/promises";
import path from "node:path";
import { test as base, chromium, expect, type BrowserContext, type Page } from "@playwright/test";
import { startMockServer, type MockServer } from "./mock-server";

export { VALID_LICENSE_KEY } from "./mock-server";

const EXTENSION_PATH = path.resolve(import.meta.dirname, "../../.output/chrome-mv3");

interface Fixtures {
  context: BrowserContext;
  extensionId: string;
  mock: MockServer;
  /** Opens the extension popup as a normal tab (E2E can't drive the real toolbar popup). */
  openPopup: () => Promise<Page>;
}

export const test = base.extend<Fixtures>({
  context: async ({}, use, testInfo) => {
    const context = await chromium.launchPersistentContext("", {
      channel: "chromium", // new headless mode, which supports extensions
      args: [
        `--disable-extensions-except=${EXTENSION_PATH}`,
        `--load-extension=${EXTENSION_PATH}`,
        // Fake external sites: *.test resolves to the mock server (see mock-server.ts)
        `--host-resolver-rules=MAP *.test 127.0.0.1:${process.env.E2E_MOCK_PORT ?? 4517}`,
      ],
      // Playwright's own `video` option doesn't reach a custom persistent context,
      // so record here and keep the files only when the test fails.
      recordVideo: { dir: testInfo.outputPath("video") },
    });
    await use(context);

    await context.close();
    const videoDir = testInfo.outputPath("video");
    if (testInfo.status !== testInfo.expectedStatus) {
      // Attach every recording, including pages the test closed itself
      const files = (await fs.readdir(videoDir).catch(() => [])).filter((f) => f.endsWith(".webm"));
      for (const [i, file] of files.entries()) {
        await testInfo.attach(`video-${i + 1}`, { path: path.join(videoDir, file), contentType: "video/webm" });
      }
    } else {
      await fs.rm(videoDir, { recursive: true, force: true });
    }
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
export type { Page };

// --- Helpers that run inside the extension page (they use the chrome.* APIs directly) ---

interface TreeNode {
  id: string;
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

/** User-created folders (not the browser's built-in roots) with the titles of their direct bookmarks. */
export async function listFolders(page: Page): Promise<{ title: string; bookmarks: string[] }[]> {
  return page.evaluate(async () => {
    const builtIn = new Set(["0", "1", "2", "3"]);
    const out: { title: string; bookmarks: string[] }[] = [];
    const walk = (nodes: TreeNode[]) => {
      for (const n of nodes) {
        if (n.children) {
          if (!builtIn.has(n.id)) {
            out.push({ title: n.title, bookmarks: n.children.filter((c) => c.url).map((c) => c.title) });
          }
          walk(n.children);
        }
      }
    };
    walk(await chrome.bookmarks.getTree());
    return out;
  });
}

/** Set the UI language preference ("auto" | "en" | "fr"), as the Settings picker does. */
export async function setLanguage(page: Page, language: "auto" | "en" | "fr"): Promise<void> {
  await page.evaluate(async (l) => {
    // WXT's "local:language" is stored under "language" in storage.local
    await chrome.storage.local.set({ language: l });
  }, language);
}

/** Override the organization settings (defaults: allowNewFolders true, batchSize 20). */
export async function setOrganizationSettings(
  page: Page,
  settings: { autoOrganize?: boolean; allowNewFolders?: boolean; batchSize?: number },
): Promise<void> {
  await page.evaluate(async (s) => {
    await chrome.storage.local.set({
      organizationSettings: { autoOrganize: false, allowNewFolders: true, batchSize: 20, ...s },
    });
  }, settings);
}

/** Pretend a valid license was activated (what the Settings flow stores). */
export async function grantPro(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await chrome.storage.local.set({ license: { key: "E2E-PRO", status: "active", validatedAt: Date.now() } });
  });
}
