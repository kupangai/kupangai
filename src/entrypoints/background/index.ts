import { createProvider } from "~/lib/ai/provider";
import { settingsStorage, organizationSettingsStorage } from "~/lib/storage/settings";
import {
  getFullTree,
  flattenBookmarks,
  extractFolders,
  getFolderPaths,
  getUncategorizedBookmarks,
} from "~/lib/bookmarks/tree";
import {
  parseAIResponse,
  ensureFolderExists,
  batchBookmarks,
} from "~/lib/bookmarks/organizer";
import { buildCategorizationPrompt, buildSingleBookmarkPrompt } from "~/lib/prompts";
import { checkBookmarks, checkWayback } from "~/lib/bookmarks/health";
import { findDuplicates } from "~/lib/bookmarks/duplicates";
import { healthCheckSettingsStorage } from "~/lib/storage/settings";
import type { MessageRequest } from "~/lib/messaging";

const HEALTH_CHECK_ALARM = "periodic-health-check";

export default defineBackground(() => {
  browser.runtime.onMessage.addListener(
    (message: MessageRequest, _sender, sendResponse) => {
      handleMessage(message).then(sendResponse);
      return true;
    },
  );

  browser.bookmarks.onCreated.addListener((_id, bookmark) => {
    autoOrganizeBookmark(bookmark);
  });

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === HEALTH_CHECK_ALARM) {
      runPeriodicHealthCheck();
    }
  });

  setupPeriodicHealthCheck();
});

async function autoOrganizeBookmark(
  bookmark: browser.Bookmarks.BookmarkTreeNode,
) {
  if (!bookmark.url) return;

  const orgSettings = await organizationSettingsStorage.get();
  if (!orgSettings.autoOrganize) return;

  const config = await settingsStorage.get();
  if (!config) return;

  try {
    const tree = await getFullTree();
    const folders = extractFolders(tree);
    const folderPaths = getFolderPaths(folders);
    const provider = createProvider(config);

    const prompt = buildSingleBookmarkPrompt(
      folderPaths,
      bookmark.title ?? "",
      bookmark.url,
    );
    const suggestedFolder = (await provider.chat(prompt)).trim();

    if (!suggestedFolder) return;

    const folderId = await ensureFolderExists(suggestedFolder, folders);
    await browser.bookmarks.move(bookmark.id, { parentId: folderId });
  } catch (e) {
    console.error("Auto-organize failed:", e);
  }
}

async function setupPeriodicHealthCheck() {
  const settings = await healthCheckSettingsStorage.get();
  if (settings.periodicChecks) {
    browser.alarms.create(HEALTH_CHECK_ALARM, {
      periodInMinutes: settings.checkIntervalHours * 60,
    });
  } else {
    browser.alarms.clear(HEALTH_CHECK_ALARM);
  }
}

async function runPeriodicHealthCheck() {
  const tree = await getFullTree();
  const bookmarks = flattenBookmarks(tree);
  const settings = await healthCheckSettingsStorage.get();
  const results = await checkBookmarks(bookmarks, 5, settings.timeoutMs);
  const broken = results.filter(
    (r) => r.status === "broken" || r.status === "error",
  );
  if (broken.length > 0) {
    console.log(`Periodic health check: ${broken.length} broken bookmarks found`);
  }
}

async function handleMessage(
  message: MessageRequest,
): Promise<Record<string, unknown>> {
  switch (message.type) {
    case "test-connection": {
      const provider = createProvider(message.config);
      return provider.testConnection();
    }

    case "ai-chat": {
      const config = await settingsStorage.get();
      if (!config) {
        return { ok: false, error: "No AI provider configured" };
      }
      const provider = createProvider(config);
      try {
        const result = await provider.chat(message.messages);
        return { ok: true, data: result };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : "AI chat failed",
        };
      }
    }

    case "get-bookmark-tree": {
      try {
        const tree = await getFullTree();
        const bookmarks = flattenBookmarks(tree);
        const folders = extractFolders(tree);
        const folderPaths = getFolderPaths(folders);
        return { ok: true, data: { bookmarks, folders, folderPaths } };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : "Failed to read bookmarks",
        };
      }
    }

    case "organize-bookmarks": {
      const config = await settingsStorage.get();
      if (!config) {
        return { ok: false, error: "No AI provider configured. Go to Settings first." };
      }
      const orgSettings = await organizationSettingsStorage.get();

      try {
        const tree = await getFullTree();
        const allBookmarks = flattenBookmarks(tree);
        const folders = extractFolders(tree);
        const folderPaths = getFolderPaths(folders);

        const bookmarks =
          message.mode === "uncategorized"
            ? getUncategorizedBookmarks(allBookmarks)
            : allBookmarks;

        if (bookmarks.length === 0) {
          return { ok: true, data: { suggestions: [], message: "No bookmarks to organize." } };
        }

        const provider = createProvider(config);
        const batches = batchBookmarks(bookmarks, orgSettings.batchSize);
        const allSuggestions: {
          bookmarkId: string;
          bookmarkTitle: string;
          bookmarkUrl: string;
          currentFolder: string;
          targetFolder: string;
          isNewFolder: boolean;
        }[] = [];

        for (const batch of batches) {
          const prompt = buildCategorizationPrompt(
            folderPaths,
            batch.map((b) => ({ id: b.id, title: b.title, url: b.url })),
            orgSettings.allowNewFolders,
          );
          const response = await provider.chat(prompt);
          const suggestions = parseAIResponse(response, batch, folderPaths);

          for (const s of suggestions) {
            if (s.targetFolder !== s.bookmark.parentPath) {
              allSuggestions.push({
                bookmarkId: s.bookmark.id,
                bookmarkTitle: s.bookmark.title,
                bookmarkUrl: s.bookmark.url,
                currentFolder: s.bookmark.parentPath,
                targetFolder: s.targetFolder,
                isNewFolder: s.isNewFolder,
              });
            }
          }
        }

        return { ok: true, data: { suggestions: allSuggestions } };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : "Organization failed",
        };
      }
    }

    case "apply-suggestions": {
      try {
        const tree = await getFullTree();
        const folders = extractFolders(tree);
        let moved = 0;
        const errors: string[] = [];

        for (const s of message.suggestions) {
          try {
            const folderId = await ensureFolderExists(s.targetFolder, folders);
            await browser.bookmarks.move(s.bookmarkId, { parentId: folderId });
            moved++;
          } catch (e) {
            errors.push(
              `Failed to move bookmark ${s.bookmarkId}: ${e instanceof Error ? e.message : "unknown"}`,
            );
          }
        }

        return { ok: true, data: { moved, errors } };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : "Apply failed",
        };
      }
    }

    case "check-url": {
      try {
        const response = await fetch(message.url, {
          method: "HEAD",
          signal: AbortSignal.timeout(10000),
        });
        return { ok: true, data: { status: response.status, alive: response.ok } };
      } catch {
        try {
          const response = await fetch(message.url, {
            method: "GET",
            signal: AbortSignal.timeout(10000),
          });
          return { ok: true, data: { status: response.status, alive: response.ok } };
        } catch (e) {
          return {
            ok: false,
            error: e instanceof Error ? e.message : "URL check failed",
          };
        }
      }
    }

    case "check-health": {
      try {
        const tree = await getFullTree();
        const bookmarks = flattenBookmarks(tree);
        const healthSettings = await healthCheckSettingsStorage.get();
        const results = await checkBookmarks(
          bookmarks,
          5,
          healthSettings.timeoutMs,
        );

        const serialized = results.map((r) => ({
          bookmarkId: r.bookmark.id,
          bookmarkTitle: r.bookmark.title,
          bookmarkUrl: r.bookmark.url,
          parentPath: r.bookmark.parentPath,
          status: r.status,
          httpStatus: r.httpStatus,
          error: r.error,
        }));

        return { ok: true, data: { results: serialized } };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : "Health check failed",
        };
      }
    }

    case "check-wayback": {
      try {
        const url = await checkWayback(message.url);
        return { ok: true, data: { waybackUrl: url } };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : "Wayback check failed",
        };
      }
    }

    case "find-duplicates": {
      try {
        const tree = await getFullTree();
        const bookmarks = flattenBookmarks(tree);
        const groups = findDuplicates(bookmarks);

        const serialized = groups.map((g) => ({
          normalizedUrl: g.normalizedUrl,
          type: g.type,
          bookmarks: g.bookmarks.map((b) => ({
            id: b.id,
            title: b.title,
            url: b.url,
            parentPath: b.parentPath,
          })),
        }));

        return { ok: true, data: { groups: serialized } };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : "Duplicate scan failed",
        };
      }
    }

    case "delete-bookmarks": {
      try {
        let deleted = 0;
        const errors: string[] = [];
        for (const id of message.ids) {
          try {
            await browser.bookmarks.remove(id);
            deleted++;
          } catch (e) {
            errors.push(`Failed to delete ${id}: ${e instanceof Error ? e.message : "unknown"}`);
          }
        }
        return { ok: true, data: { deleted, errors } };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : "Delete failed",
        };
      }
    }

    default:
      return { ok: false, error: "Unknown message type" };
  }
}
