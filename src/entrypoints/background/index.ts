import { createProvider } from "~/lib/ai/provider";
import { settingsStorage, organizationSettingsStorage } from "~/lib/storage/settings";
import {
  getFullTree,
  getLiveBookmarkIds,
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
import { buildCategorizationPrompt, buildSingleBookmarkPrompt, buildNotesPrompt, buildTagsPrompt } from "~/lib/prompts";
import { checkBookmarks, checkWayback } from "~/lib/bookmarks/health";
import { hasAllSites } from "~/lib/permissions";
import { findDuplicates, planDeletions, pruneGroups, type DuplicateType } from "~/lib/bookmarks/duplicates";
import { autoOrganizedIds, computeInsights } from "~/lib/bookmarks/insights";
import { healthCheckSettingsStorage } from "~/lib/storage/settings";
import { historyStorage } from "~/lib/storage/history";
import { notesStorage } from "~/lib/storage/notes";
import { tagStorage } from "~/lib/storage/tags";
import {
  getLicense,
  setLicense,
  clearLicense,
  isPremiumActive,
  validateLicenseKey,
  revalidateIfNeeded,
} from "~/lib/license";
import {
  organizeOp,
  healthOp,
  notesOp,
  tagsOp,
  duplicatesOp,
  cleanFoldersOp,
  mergeFoldersOp,
  autoOrganizeRetryQueue,
  type OrganizeOperation,
  type OrganizeSuggestion,
  type HealthItem,
  type DuplicateFolderGroupData,
} from "~/lib/storage/operation";
import type { MessageRequest } from "~/lib/messaging";
import { tr, trSync, getLocale } from "~/lib/i18n/background";
import { LOCALE_ENGLISH_NAMES } from "~/lib/i18n/core";

const HEALTH_CHECK_ALARM = "periodic-health-check";
const AUTO_ORGANIZE_RETRY_ALARM = "auto-organize-retry";
const ROOT_FOLDER_IDS = new Set(["0", "1", "2", "3", "toolbar_____", "menu________", "unfiled_____", "mobile______"]);
async function aiLanguageOptions(folderPaths?: string[]) {
  const language = LOCALE_ENGLISH_NAMES[await getLocale()];
  const paths = folderPaths ?? getFolderPaths(extractFolders(await getFullTree()));
  return { language, folderSample: paths.slice(0, 15) };
}

async function premiumRequired() {
  return { ok: false, error: await tr("error.premiumRequired") } as const;
}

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
    } else if (alarm.name === AUTO_ORGANIZE_RETRY_ALARM) {
      drainAutoOrganizeRetryQueue();
    }
  });

  setupPeriodicHealthCheck();
  setupAutoOrganizeRetryAlarm();
  revalidateIfNeeded(__POLAR_ORG_ID__);

  const g = globalThis as Record<string, unknown>;
  const c = g.chrome as { sidePanel?: { setPanelBehavior(opts: { openPanelOnActionClick: boolean }): void } } | undefined;
  if (c?.sidePanel) {
    c.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  }
});

async function autoOrganizeBookmark(
  bookmark: Browser.bookmarks.BookmarkTreeNode,
) {
  if (!bookmark.url) return;

  const orgSettings = await organizationSettingsStorage.get();
  if (!orgSettings.autoOrganize) return;

  if (!(await isPremiumActive())) return;

  const config = await settingsStorage.get();
  if (!config) return;

  try {
    await autoOrganizeSingle(bookmark.id, bookmark.title ?? "", bookmark.url, config);
    drainAutoOrganizeRetryQueue();
  } catch (e) {
    console.error("Auto-organize failed:", e);
    await autoOrganizeRetryQueue.push({
      bookmarkId: bookmark.id,
      title: bookmark.title ?? "",
      url: bookmark.url,
    });
    await setupAutoOrganizeRetryAlarm();
  }
}

async function autoOrganizeSingle(
  bookmarkId: string,
  title: string,
  url: string,
  config: Awaited<ReturnType<typeof settingsStorage.get>>,
) {
  if (!config) throw new Error(await tr("error.noProvider"));

  const tree = await getFullTree();
  const folders = extractFolders(tree);
  const folderPaths = getFolderPaths(folders);
  const provider = createProvider(config);

  const prompt = buildSingleBookmarkPrompt(folderPaths, title, url, LOCALE_ENGLISH_NAMES[await getLocale()]);
  const suggestedFolder = (await provider.chat(prompt)).trim();
  if (!suggestedFolder) return;

  if (!(await getLiveBookmarkIds()).has(bookmarkId)) return;

  const [node] = await browser.bookmarks.get(bookmarkId);
  const originalParentId = node?.parentId ?? "1";
  const folderId = await ensureFolderExists(suggestedFolder, folders);
  await browser.bookmarks.move(bookmarkId, { parentId: folderId });

  await historyStorage.push({
    type: "move",
    targetFolder: suggestedFolder,
    auto: true,
    bookmarkId,
    title,
    url,
    originalParentId,
  });
}

async function setupAutoOrganizeRetryAlarm() {
  const queue = await autoOrganizeRetryQueue.getRetryable();
  if (queue.length > 0) {
    browser.alarms.create(AUTO_ORGANIZE_RETRY_ALARM, { periodInMinutes: 15 });
  } else {
    browser.alarms.clear(AUTO_ORGANIZE_RETRY_ALARM);
  }
}

async function drainAutoOrganizeRetryQueue() {
  const orgSettings = await organizationSettingsStorage.get();
  if (!orgSettings.autoOrganize) return;
  if (!(await isPremiumActive())) return;

  const config = await settingsStorage.get();
  if (!config) return;

  const items = await autoOrganizeRetryQueue.getRetryable();
  if (items.length === 0) {
    browser.alarms.clear(AUTO_ORGANIZE_RETRY_ALARM);
    return;
  }

  for (const item of items) {
    try {
      const [node] = await browser.bookmarks.get(item.bookmarkId).catch(() => [null]);
      if (!node || !(await getLiveBookmarkIds()).has(item.bookmarkId)) {
        await autoOrganizeRetryQueue.remove(item.bookmarkId);
        continue;
      }
      await autoOrganizeSingle(item.bookmarkId, item.title, item.url, config);
      await autoOrganizeRetryQueue.remove(item.bookmarkId);
    } catch {
      await autoOrganizeRetryQueue.push({
        bookmarkId: item.bookmarkId,
        title: item.title,
        url: item.url,
      });
      break;
    }
  }

  await autoOrganizeRetryQueue.prune();
  await setupAutoOrganizeRetryAlarm();
}

async function setupPeriodicHealthCheck() {
  const settings = await healthCheckSettingsStorage.get();
  if (settings.periodicChecks && (await isPremiumActive())) {
    browser.alarms.create(HEALTH_CHECK_ALARM, {
      periodInMinutes: settings.checkIntervalHours * 60,
    });
  } else {
    browser.alarms.clear(HEALTH_CHECK_ALARM);
  }
}

async function updateBadge(brokenCount: number) {
  const text = brokenCount > 0 ? String(brokenCount) : "";
  await browser.action.setBadgeText({ text });
  await browser.action.setBadgeBackgroundColor({
    color: brokenCount > 0 ? "#dc2626" : "#6366f1",
  });
}

async function runPeriodicHealthCheck() {
  // Without access every link would look broken
  if (!(await hasAllSites())) return;
  const tree = await getFullTree();
  const bookmarks = flattenBookmarks(tree);
  const settings = await healthCheckSettingsStorage.get();
  const results = await checkBookmarks(bookmarks, 5, settings.timeoutMs);
  const broken = results.filter(
    (r) => r.status === "broken" || r.status === "error",
  );
  await updateBadge(broken.length);
}

function findEmptyFolders(
  nodes: Browser.bookmarks.BookmarkTreeNode[],
): Browser.bookmarks.BookmarkTreeNode[] {
  const empties: Browser.bookmarks.BookmarkTreeNode[] = [];
  for (const node of nodes) {
    if (!node.url && node.children) {
      empties.push(...findEmptyFolders(node.children));
      const hasContent = node.children.some(
        (c: Browser.bookmarks.BookmarkTreeNode) => c.url || (c.children && c.children.length > 0),
      );
      if (!hasContent && !ROOT_FOLDER_IDS.has(node.id)) {
        empties.push(node);
      }
    }
  }
  return empties;
}

const abortFlags = new Set<string>();

function isAborted(operation: string): boolean {
  return abortFlags.has(operation);
}

async function runOrganizeInBackground(mode: "all" | "uncategorized") {
  abortFlags.delete("organize");
  const op: OrganizeOperation = {
    status: "analyzing",
    progress: null,
    applyProgress: null,
    suggestions: [],
    result: null,
    error: null,
    startedAt: Date.now(),
  };
  await organizeOp.set(op);

  try {
    const config = await settingsStorage.get();
    if (!config) throw new Error(await tr("error.noProvider"));
    const orgSettings = await organizationSettingsStorage.get();

    const tree = await getFullTree();
    const allBookmarks = flattenBookmarks(tree);
    const folders = extractFolders(tree);
    const folderPaths = getFolderPaths(folders);

    const bookmarks =
      mode === "uncategorized"
        ? getUncategorizedBookmarks(allBookmarks, tree)
        : allBookmarks;

    if (bookmarks.length === 0) {
      await organizeOp.set({ ...op, status: "preview", suggestions: [] });
      return;
    }

    const provider = createProvider(config);
    const batches = batchBookmarks(bookmarks, orgSettings.batchSize);
    const allSuggestions: OrganizeSuggestion[] = [];

    op.progress = {
      processedBatches: 0,
      totalBatches: batches.length,
      processedItems: 0,
      totalItems: bookmarks.length,
    };
    await organizeOp.set({ ...op });

    for (let i = 0; i < batches.length; i++) {
      if (isAborted("organize")) return;
      const batch = batches[i]!;
      const prompt = buildCategorizationPrompt(
        folderPaths,
        batch.map((b) => ({ id: b.id, title: b.title, url: b.url })),
        orgSettings.allowNewFolders,
        { language: LOCALE_ENGLISH_NAMES[await getLocale()], unsortedFolder: await tr("organize.unsortedFolder") },
      );
      const response = await provider.chat(prompt);
      if (isAborted("organize")) return;
      const suggestions = parseAIResponse(response, batch, folderPaths, (preview) => trSync("error.invalidJson", { preview }));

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

      op.progress = {
        processedBatches: i + 1,
        totalBatches: batches.length,
        processedItems: Math.min(
          (i + 1) * orgSettings.batchSize,
          bookmarks.length,
        ),
        totalItems: bookmarks.length,
      };
      op.suggestions = allSuggestions;
      if (isAborted("organize")) return;
      await organizeOp.set({ ...op });
    }

    if (isAborted("organize")) return;
    await organizeOp.set({
      ...op,
      status: "preview",
      suggestions: allSuggestions,
    });
  } catch (e) {
    if (!isAborted("organize")) {
      await organizeOp.set({
        ...op,
        status: "error",
        error: e instanceof Error ? e.message : trSync("organize.failed"),
      });
    }
  }
}

async function runApplySuggestionsInBackground(
  suggestions: { bookmarkId: string; targetFolder: string }[],
) {
  abortFlags.delete("apply");
  const op = await organizeOp.get();
  await organizeOp.set({
    ...op,
    status: "applying",
    applyProgress: { current: 0, total: suggestions.length },
    result: null,
  });

  try {
    const tree = await getFullTree();
    const folders = extractFolders(tree);
    const liveIds = new Set(flattenBookmarks(tree).map((b) => b.id));
    let moved = 0;
    const errors: string[] = [];

    for (let i = 0; i < suggestions.length; i++) {
      if (isAborted("apply")) break;
      const s = suggestions[i]!;
      try {
        if (!liveIds.has(s.bookmarkId)) continue;
        const [bm] = await browser.bookmarks.get(s.bookmarkId);
        if (!bm) continue;
        const originalParentId = bm.parentId ?? "1";
        const originalIndex = bm.index;

        const folderId = await ensureFolderExists(s.targetFolder, folders);
        await browser.bookmarks.move(s.bookmarkId, { parentId: folderId });

        await historyStorage.push({
          type: "move",
          targetFolder: s.targetFolder,
          bookmarkId: s.bookmarkId,
          title: bm.title ?? "",
          url: bm.url,
          originalParentId,
          originalIndex,
        });
        moved++;
      } catch (e) {
        errors.push(
          `Failed to move bookmark ${s.bookmarkId}: ${e instanceof Error ? e.message : "unknown"}`,
        );
      }

      if (isAborted("apply")) break;
      if ((i + 1) % 10 === 0 || i === suggestions.length - 1) {
        await organizeOp.set({
          ...op,
          status: "applying",
          applyProgress: { current: i + 1, total: suggestions.length },
          result: null,
        });
      }
    }

    if (!isAborted("apply")) {
      await organizeOp.set({
        ...op,
        status: "done",
        applyProgress: { current: suggestions.length, total: suggestions.length },
        result: { moved, errors },
        suggestions: [],
      });
    }
  } catch (e) {
    if (!isAborted("apply")) {
      await organizeOp.set({
        ...op,
        status: "error",
        applyProgress: null,
        error: e instanceof Error ? e.message : trSync("error.applyFailed"),
      });
    }
  }
}

async function runHealthCheckInBackground() {
  abortFlags.delete("health");
  await healthOp.set({
    status: "running",
    progress: null,
    deleteProgress: null,
    replaceProgress: null,
    results: [],
    error: null,
    startedAt: Date.now(),
  });

  try {
    if (!(await hasAllSites())) throw new Error(await tr("error.noSiteAccess"));
    const tree = await getFullTree();
    const bookmarks = flattenBookmarks(tree);
    const healthSettings = await healthCheckSettingsStorage.get();

    const partialResults: HealthItem[] = [];
    let lastFlush = 0;

    const results = await checkBookmarks(
      bookmarks,
      5,
      healthSettings.timeoutMs,
      async (checked, total) => {
        if (isAborted("health")) return;
        if (checked - lastFlush >= 10 || checked === total) {
          lastFlush = checked;
          await healthOp.set({
            status: "running",
            progress: { current: checked, total },
            deleteProgress: null,
            replaceProgress: null,
            results: partialResults,
            error: null,
            startedAt: null,
          });
        }
      },
      () => isAborted("health"),
    );

    if (isAborted("health")) return;

    const serialized: HealthItem[] = results.map((r) => ({
      bookmarkId: r.bookmark.id,
      bookmarkTitle: r.bookmark.title,
      bookmarkUrl: r.bookmark.url,
      parentPath: r.bookmark.parentPath,
      status: r.status,
      httpStatus: r.httpStatus,
      error: r.error,
    }));

    const broken = results.filter(
      (r) => r.status === "broken" || r.status === "error",
    );
    await updateBadge(broken.length);

    await healthOp.set({
      status: "done",
      progress: { current: results.length, total: results.length },
      deleteProgress: null,
      replaceProgress: null,
      results: serialized,
      error: null,
      startedAt: null,
      completedAt: Date.now(),
    });

    // Second pass: fetch Wayback URLs for broken/error bookmarks
    const unhealthy = serialized.filter(
      (r) => r.status === "broken" || r.status === "error",
    );
    if (unhealthy.length > 0 && !isAborted("health")) {
      await fetchWaybackUrls(serialized, unhealthy);
    }
  } catch (e) {
    if (!isAborted("health")) {
      await healthOp.set({
        status: "error",
        progress: null,
        deleteProgress: null,
        replaceProgress: null,
        results: [],
        error: e instanceof Error ? e.message : trSync("health.failed"),
        startedAt: null,
      });
    }
  }
}

async function fetchWaybackUrls(allResults: HealthItem[], unhealthy: HealthItem[]) {
  const waybackMap = new Map<string, string | null>();
  const queue = [...unhealthy];
  let checked = 0;

  async function worker() {
    while (queue.length > 0) {
      if (isAborted("health")) return;
      const item = queue.shift()!;
      const waybackUrl = await checkWayback(item.bookmarkUrl);
      waybackMap.set(item.bookmarkId, waybackUrl);
      checked++;

      if (checked % 5 === 0 || queue.length === 0) {
        if (isAborted("health")) return;
        const updated = allResults.map((r) =>
          waybackMap.has(r.bookmarkId) ? { ...r, waybackUrl: waybackMap.get(r.bookmarkId) } : r,
        );
        await healthOp.set({
          status: "done",
          progress: { current: allResults.length, total: allResults.length },
          deleteProgress: null,
          replaceProgress: null,
          results: updated,
          error: null,
          startedAt: null,
        });
      }
    }
  }

  const workers = Array.from({ length: 5 }, () => worker());
  await Promise.all(workers);
}

/** Keeps finished health results, and the badge, in step with deletions made elsewhere. */
async function dropFromHealthResults(ids: Set<string>) {
  const current = await healthOp.get();
  if (current.status !== "done" || !current.results.some((r) => ids.has(r.bookmarkId))) return;
  const results = current.results.filter((r) => !ids.has(r.bookmarkId));
  await updateBadge(results.filter((r) => r.status === "broken" || r.status === "error").length);
  await healthOp.set({ ...current, results });
}

async function runBulkDeleteUnhealthyInBackground(statuses: string[]) {
  abortFlags.delete("health-delete");
  const current = await healthOp.get();
  const toDelete = current.results.filter((r) => statuses.includes(r.status));
  if (toDelete.length === 0) return;

  await healthOp.set({
    ...current,
    status: "deleting",
    deleteProgress: { current: 0, total: toDelete.length },
    replaceProgress: null,
  });

  const deletedIds = new Set<string>();
  const CHUNK = 50;

  try {
    for (let i = 0; i < toDelete.length; i += CHUNK) {
      if (isAborted("health-delete")) break;
      const chunk = toDelete.slice(i, i + CHUNK);
      for (const item of chunk) {
        try { await browser.bookmarks.remove(item.bookmarkId); } catch {}
        deletedIds.add(item.bookmarkId);
      }

      if (isAborted("health-delete")) break;
      const remaining = current.results.filter((r) => !deletedIds.has(r.bookmarkId));
      await healthOp.set({
        status: "deleting",
        progress: current.progress,
        deleteProgress: { current: deletedIds.size, total: toDelete.length },
        replaceProgress: null,
        results: remaining,
        error: null,
        startedAt: null,
      });
    }

    if (!isAborted("health-delete")) {
      const remaining = current.results.filter((r) => !deletedIds.has(r.bookmarkId));
      const broken = remaining.filter((r) => r.status === "broken" || r.status === "error");
      await updateBadge(broken.length);
      await healthOp.set({
        status: "done",
        progress: current.progress,
        deleteProgress: null,
        replaceProgress: null,
        results: remaining,
        error: null,
        startedAt: null,
      });
    }
  } catch (e) {
    if (!isAborted("health-delete")) {
      const remaining = current.results.filter((r) => !deletedIds.has(r.bookmarkId));
      await healthOp.set({
        status: "error",
        progress: current.progress,
        deleteProgress: null,
        replaceProgress: null,
        results: remaining,
        error: e instanceof Error ? e.message : trSync("error.bulkDeleteFailed"),
        startedAt: null,
      });
    }
  }
}

async function runBulkReplaceWithArchiveInBackground(ids?: string[]) {
  abortFlags.delete("health-replace");
  const current = await healthOp.get();
  const toReplace = current.results.filter((r) => r.waybackUrl && (!ids || ids.includes(r.bookmarkId)));
  if (toReplace.length === 0) return;

  await healthOp.set({
    ...current,
    status: "replacing",
    replaceProgress: { current: 0, total: toReplace.length },
    deleteProgress: null,
  });

  let replaced = 0;
  const replacedIds = new Set<string>();

  try {
    for (let i = 0; i < toReplace.length; i++) {
      if (isAborted("health-replace")) break;
      const item = toReplace[i]!;
      try {
        await browser.bookmarks.update(item.bookmarkId, { url: item.waybackUrl! });
        replacedIds.add(item.bookmarkId);
        replaced++;
      } catch {}

      if (isAborted("health-replace")) break;
      if ((i + 1) % 10 === 0 || i === toReplace.length - 1) {
        const updated = current.results.map((r) =>
          replacedIds.has(r.bookmarkId)
            ? { ...r, status: "alive", bookmarkUrl: r.waybackUrl!, waybackUrl: null }
            : r,
        );
        await healthOp.set({
          status: "replacing",
          progress: current.progress,
          deleteProgress: null,
          replaceProgress: { current: i + 1, total: toReplace.length },
          results: updated,
          error: null,
          startedAt: null,
        });
      }
    }

    if (!isAborted("health-replace")) {
      const updated = current.results.map((r) =>
        replacedIds.has(r.bookmarkId)
          ? { ...r, status: "alive", bookmarkUrl: r.waybackUrl!, waybackUrl: null }
          : r,
      );
      const broken = updated.filter((r) => r.status === "broken" || r.status === "error");
      await updateBadge(broken.length);
      await healthOp.set({
        status: "done",
        progress: current.progress,
        deleteProgress: null,
        replaceProgress: null,
        results: updated,
        error: null,
        startedAt: null,
      });
    }
  } catch (e) {
    if (!isAborted("health-replace")) {
      await healthOp.set({
        status: "error",
        progress: current.progress,
        deleteProgress: null,
        replaceProgress: null,
        results: current.results,
        error: e instanceof Error ? e.message : trSync("error.bulkReplaceFailed"),
        startedAt: null,
      });
    }
  }
}

async function runGenerateNotesInBackground(regenerate = false, bookmarkIds?: string[]) {
  abortFlags.delete("notes");
  await notesOp.set({
    status: "running",
    progress: null,
    generatedCount: 0,
    error: null,
    startedAt: Date.now(),
  });

  try {
    if (!(await isPremiumActive())) {
      await notesOp.set({ status: "error", progress: null, generatedCount: 0, error: (await premiumRequired()).error, startedAt: null });
      return;
    }
    const config = await settingsStorage.get();
    if (!config) throw new Error(await tr("error.noProvider"));

    const tree = await getFullTree();
    const allBookmarks = flattenBookmarks(tree);
    const existingNotes = await notesStorage.getAll();
    const bookmarkData = allBookmarks
      .filter((b) => b.url && (!bookmarkIds || bookmarkIds.includes(b.id)) && (regenerate || !existingNotes[b.id]))
      .map((b) => ({ id: b.id, title: b.title, url: b.url }));

    if (bookmarkData.length === 0) {
      await notesOp.set({ status: "done", progress: null, generatedCount: 0, error: null, startedAt: null });
      return;
    }

    const provider = createProvider(config);
    const aiLang = await aiLanguageOptions();
    const batches = batchBookmarks(bookmarkData, 30);
    let totalGenerated = 0;

    for (let i = 0; i < batches.length; i++) {
      if (isAborted("notes")) return;
      const batch = batches[i]!;
      const prompt = buildNotesPrompt(batch, aiLang);
      const response = await provider.chat(prompt);
      if (isAborted("notes")) return;
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed: Record<string, string> = JSON.parse(jsonMatch[0]);
        await notesStorage.setBatch(parsed);
        totalGenerated += Object.keys(parsed).length;
      }

      if (isAborted("notes")) return;
      await notesOp.set({
        status: "running",
        progress: {
          processedBatches: i + 1,
          totalBatches: batches.length,
          processedItems: Math.min((i + 1) * 30, bookmarkData.length),
          totalItems: bookmarkData.length,
        },
        generatedCount: totalGenerated,
        error: null,
        startedAt: null,
      });
    }

    if (isAborted("notes")) return;
    await notesOp.set({
      status: "done",
      progress: null,
      generatedCount: totalGenerated,
      error: null,
      startedAt: null,
    });
  } catch (e) {
    if (!isAborted("notes")) {
      await notesOp.set({
        status: "error",
        progress: null,
        generatedCount: 0,
        error: e instanceof Error ? e.message : trSync("error.notesFailed"),
        startedAt: null,
      });
    }
  }
}

async function runGenerateTagsInBackground(regenerate = false) {
  abortFlags.delete("tags");
  await tagsOp.set({
    status: "running",
    progress: null,
    generatedCount: 0,
    error: null,
    startedAt: Date.now(),
  });

  try {
    if (!(await isPremiumActive())) {
      await tagsOp.set({ status: "error", progress: null, generatedCount: 0, error: (await premiumRequired()).error, startedAt: null });
      return;
    }
    const config = await settingsStorage.get();
    if (!config) throw new Error(await tr("error.noProvider"));

    const tree = await getFullTree();
    const allBookmarks = flattenBookmarks(tree);
    const existingTagMap = await tagStorage.getAll();
    const bookmarkData = allBookmarks
      .filter((b) => b.url && (regenerate || !existingTagMap[b.id] || existingTagMap[b.id]!.length === 0))
      .map((b) => ({ id: b.id, title: b.title, url: b.url }));

    if (bookmarkData.length === 0) {
      await tagsOp.set({ status: "done", progress: null, generatedCount: 0, error: null, startedAt: null });
      return;
    }

    const existingTags = regenerate ? [] : await tagStorage.getAllTags();
    const provider = createProvider(config);
    const aiLang = await aiLanguageOptions();
    const batches = batchBookmarks(bookmarkData, 30);
    const allTags: Record<string, string[]> = {};
    let totalGenerated = 0;

    for (let i = 0; i < batches.length; i++) {
      if (isAborted("tags")) return;
      const batch = batches[i]!;
      const prompt = buildTagsPrompt(batch, existingTags, aiLang);
      const response = await provider.chat(prompt);
      if (isAborted("tags")) return;
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed: Record<string, string[]> = JSON.parse(jsonMatch[0]);
        Object.assign(allTags, parsed);
        totalGenerated += Object.keys(parsed).length;
      }

      if (isAborted("tags")) return;
      await tagsOp.set({
        status: "running",
        progress: {
          processedBatches: i + 1,
          totalBatches: batches.length,
          processedItems: Math.min((i + 1) * 30, bookmarkData.length),
          totalItems: bookmarkData.length,
        },
        generatedCount: totalGenerated,
        error: null,
        startedAt: null,
      });
    }

    if (isAborted("tags")) return;
    const MAX_UNIQUE_TAGS = 50;
    const allowedTags = new Set(existingTags);
    for (const tags of Object.values(allTags)) {
      for (const t of tags) allowedTags.add(t);
    }
    if (allowedTags.size > MAX_UNIQUE_TAGS) {
      const allowed = new Set(existingTags);
      const newTags = [...allowedTags].filter((t) => !allowed.has(t));
      const budget = MAX_UNIQUE_TAGS - allowed.size;
      const kept = new Set([...allowed, ...newTags.slice(0, Math.max(0, budget))]);
      for (const [id, tags] of Object.entries(allTags)) {
        allTags[id] = tags.filter((t) => kept.has(t));
      }
    }

    if (regenerate) {
      await tagStorage.replaceBatch(allTags);
    } else {
      await tagStorage.setBatch(allTags);
    }
    await tagsOp.set({
      status: "done",
      progress: null,
      generatedCount: totalGenerated,
      error: null,
      startedAt: null,
    });
  } catch (e) {
    if (!isAborted("tags")) {
      await tagsOp.set({
        status: "error",
        progress: null,
        generatedCount: 0,
        error: e instanceof Error ? e.message : trSync("error.tagsFailed"),
        startedAt: null,
      });
    }
  }
}

async function runDuplicatesScanInBackground() {
  abortFlags.delete("duplicates");
  await duplicatesOp.set({
    status: "running",
    groups: [],
    folderGroups: [],
    deleteProgress: null,
    error: null,
    startedAt: Date.now(),
  });

  try {
    const tree = await getFullTree();
    const bookmarks = flattenBookmarks(tree);
    const groups = findDuplicates(bookmarks);
    const folderGroups = collectDuplicateFolderGroupsForDisplay(tree);

    const serialized = groups.map((g) => ({
      normalizedUrl: g.normalizedUrl,
      type: g.type,
      bookmarks: g.bookmarks.map((b) => ({
        id: b.id,
        title: b.title,
        url: b.url,
        parentPath: b.parentPath,
        dateAdded: b.dateAdded,
      })),
    }));

    if (isAborted("duplicates")) return;
    await duplicatesOp.set({
      status: "done",
      groups: serialized,
      folderGroups,
      deleteProgress: null,
      error: null,
      startedAt: null,
      completedAt: Date.now(),
    });
  } catch (e) {
    if (!isAborted("duplicates")) {
      await duplicatesOp.set({
        status: "error",
        groups: [],
        folderGroups: [],
        deleteProgress: null,
        error: e instanceof Error ? e.message : trSync("error.scanFailed"),
        startedAt: null,
      });
    }
  }
}

async function runBulkDeleteDuplicatesInBackground(groupType?: DuplicateType) {
  abortFlags.delete("duplicates-delete");
  const stored = await duplicatesOp.get();
  if (stored.groups.length === 0) return;

  // The scan may be stale: a group must not "keep" a bookmark that is already gone
  const existing = new Set(flattenBookmarks(await getFullTree()).map((bm) => bm.id));
  const gone = new Set(
    stored.groups.flatMap((g) => g.bookmarks).filter((bm) => !existing.has(bm.id)).map((bm) => bm.id),
  );
  const current = { ...stored, groups: pruneGroups(stored.groups, gone) };

  const allToDelete = planDeletions(current.groups.filter((g) => !groupType || g.type === groupType));
  if (allToDelete.length === 0) {
    await duplicatesOp.set(current);
    return;
  }

  await duplicatesOp.set({
    ...current,
    status: "deleting",
    deleteProgress: { current: 0, total: allToDelete.length },
  });

  const deletedIds = new Set<string>();
  const CHUNK = 50;

  try {
    for (let i = 0; i < allToDelete.length; i += CHUNK) {
      if (isAborted("duplicates-delete")) break;
      const chunk = allToDelete.slice(i, i + CHUNK);
      for (const id of chunk) {
        try { await browser.bookmarks.remove(id); } catch {}
        deletedIds.add(id);
      }

      if (isAborted("duplicates-delete")) break;
      const remaining = pruneGroups(current.groups, deletedIds);
      await duplicatesOp.set({
        status: "deleting",
        groups: remaining,
        folderGroups: current.folderGroups,
        deleteProgress: { current: deletedIds.size, total: allToDelete.length },
        error: null,
        startedAt: null,
      });
    }

    const remaining = pruneGroups(current.groups, deletedIds);
    await duplicatesOp.set({
      status: "done",
      groups: remaining,
      folderGroups: current.folderGroups,
      deleteProgress: null,
      error: null,
      startedAt: null,
    });
  } catch (e) {
    if (!isAborted("duplicates-delete")) {
      const remaining = pruneGroups(current.groups, deletedIds);
      await duplicatesOp.set({
        status: "error",
        groups: remaining,
        folderGroups: current.folderGroups,
        deleteProgress: null,
        error: e instanceof Error ? e.message : trSync("error.bulkDeleteFailed"),
        startedAt: null,
      });
    }
  }
}

async function runCleanFoldersInBackground() {
  abortFlags.delete("clean-folders");
  await cleanFoldersOp.set({
    status: "running",
    progress: null,
    removedCount: 0,
    error: null,
  });

  try {
    const tree = await getFullTree();
    const empties = findEmptyFolders(tree);

    if (empties.length === 0) {
      await cleanFoldersOp.set({ status: "done", progress: null, removedCount: 0, error: null });
      return;
    }

    await cleanFoldersOp.set({
      status: "running",
      progress: { current: 0, total: empties.length },
      removedCount: 0,
      error: null,
    });

    let removed = 0;
    for (let i = 0; i < empties.length; i++) {
      if (isAborted("clean-folders")) break;
      const folder = empties[i]!;
      try {
        await browser.bookmarks.removeTree(folder.id);
        removed++;
      } catch {}

      if (isAborted("clean-folders")) break;
      if ((i + 1) % 5 === 0 || i === empties.length - 1) {
        await cleanFoldersOp.set({
          status: "running",
          progress: { current: i + 1, total: empties.length },
          removedCount: removed,
          error: null,
        });
      }
    }

    if (!isAborted("clean-folders")) {
      await cleanFoldersOp.set({
        status: "done",
        progress: { current: empties.length, total: empties.length },
        removedCount: removed,
        error: null,
      });
    }
  } catch (e) {
    if (!isAborted("clean-folders")) {
      await cleanFoldersOp.set({
        status: "error",
        progress: null,
        removedCount: 0,
        error: e instanceof Error ? e.message : trSync("dashboard.cleanFailed"),
      });
    }
  }
}

interface DuplicateFolderGroup {
  name: string;
  keep: Browser.bookmarks.BookmarkTreeNode;
  duplicates: Browser.bookmarks.BookmarkTreeNode[];
}

function findDuplicateFolderGroups(
  nodes: Browser.bookmarks.BookmarkTreeNode[],
): DuplicateFolderGroup[] {
  const folders = nodes.filter((n) => !n.url && n.children);
  const byName = new Map<string, Browser.bookmarks.BookmarkTreeNode[]>();
  for (const folder of folders) {
    const key = (folder.title ?? "").toLowerCase().trim();
    if (!key) continue;
    const list = byName.get(key) ?? [];
    list.push(folder);
    byName.set(key, list);
  }
  const groups: DuplicateFolderGroup[] = [];
  for (const [, list] of byName) {
    if (list.length < 2) continue;
    list.sort((a, b) => (a.dateAdded ?? 0) - (b.dateAdded ?? 0));
    groups.push({ name: list[0]!.title ?? "", keep: list[0]!, duplicates: list.slice(1) });
  }
  return groups;
}

async function collectAllDuplicateFolderMerges(
  tree: Browser.bookmarks.BookmarkTreeNode[],
): Promise<{ keepId: string; duplicateId: string; duplicateTitle: string; parentId: string }[]> {
  const merges: { keepId: string; duplicateId: string; duplicateTitle: string; parentId: string }[] = [];

  function walk(nodes: Browser.bookmarks.BookmarkTreeNode[]) {
    for (const node of nodes) {
      if (!node.url && node.children) {
        walk(node.children);
      }
    }
    const groups = findDuplicateFolderGroups(nodes);
    for (const group of groups) {
      for (const dup of group.duplicates) {
        merges.push({
          keepId: group.keep.id,
          duplicateId: dup.id,
          duplicateTitle: dup.title ?? "",
          parentId: dup.parentId ?? "1",
        });
      }
    }
  }

  for (const root of tree) {
    if (root.children) walk(root.children);
  }
  return merges;
}

function collectDuplicateFolderGroupsForDisplay(
  tree: Browser.bookmarks.BookmarkTreeNode[],
): DuplicateFolderGroupData[] {
  const result: DuplicateFolderGroupData[] = [];

  function walk(nodes: Browser.bookmarks.BookmarkTreeNode[], parentPath: string) {
    const groups = findDuplicateFolderGroups(nodes);
    for (const group of groups) {
      result.push({
        name: group.keep.title ?? "",
        parentPath,
        folders: [group.keep, ...group.duplicates].map((f) => ({
          id: f.id,
          title: f.title ?? "",
          parentPath,
          childCount: f.children?.length ?? 0,
          dateAdded: f.dateAdded,
        })),
      });
    }
    for (const node of nodes) {
      if (!node.url && node.children) {
        walk(node.children, parentPath ? `${parentPath}/${node.title ?? ""}` : (node.title ?? ""));
      }
    }
  }

  for (const root of tree) {
    if (root.children) walk(root.children, "");
  }
  return result;
}

async function runMergeFoldersInBackground() {
  abortFlags.delete("merge-folders");
  await mergeFoldersOp.set({
    status: "running",
    progress: null,
    mergedCount: 0,
    error: null,
  });

  try {
    const tree = await getFullTree();
    const merges = await collectAllDuplicateFolderMerges(tree);

    if (merges.length === 0) {
      await mergeFoldersOp.set({ status: "done", progress: null, mergedCount: 0, error: null });
      return;
    }

    await mergeFoldersOp.set({
      status: "running",
      progress: { current: 0, total: merges.length },
      mergedCount: 0,
      error: null,
    });

    let merged = 0;
    for (let i = 0; i < merges.length; i++) {
      if (isAborted("merge-folders")) break;
      const { keepId, duplicateId, duplicateTitle, parentId } = merges[i]!;

      try {
        const children = await browser.bookmarks.getChildren(duplicateId);
        for (const child of children) {
          if (isAborted("merge-folders")) break;
          await browser.bookmarks.move(child.id, { parentId: keepId });
        }
        if (isAborted("merge-folders")) break;

        await browser.bookmarks.removeTree(duplicateId);
        merged++;
      } catch {}

      if (isAborted("merge-folders")) break;
      if ((i + 1) % 3 === 0 || i === merges.length - 1) {
        await mergeFoldersOp.set({
          status: "running",
          progress: { current: i + 1, total: merges.length },
          mergedCount: merged,
          error: null,
        });
      }
    }

    if (!isAborted("merge-folders")) {
      await mergeFoldersOp.set({
        status: "done",
        progress: { current: merges.length, total: merges.length },
        mergedCount: merged,
        error: null,
      });
    }
  } catch (e) {
    if (!isAborted("merge-folders")) {
      await mergeFoldersOp.set({
        status: "error",
        progress: null,
        mergedCount: 0,
        error: e instanceof Error ? e.message : trSync("dashboard.mergeFailed"),
      });
    }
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
        return { ok: false, error: await tr("error.noProvider") };
      }
      const provider = createProvider(config);
      try {
        const result = await provider.chat(message.messages);
        return { ok: true, data: result };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : trSync("error.chatFailed"),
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
          error: e instanceof Error ? e.message : trSync("error.readBookmarks"),
        };
      }
    }

    case "get-dashboard-stats": {
      try {
        const tree = await getFullTree();
        const bookmarks = flattenBookmarks(tree);
        const [notes, tags] = await Promise.all([notesStorage.getAll(), tagStorage.getAll()]);
        const ids = new Set(bookmarks.map((b) => b.id));
        return {
          ok: true,
          data: {
            bookmarks: bookmarks.length,
            folders: getFolderPaths(extractFolders(tree)).length,
            uncategorized: getUncategorizedBookmarks(bookmarks, tree).length,
            emptyFolders: findEmptyFolders(tree).length,
            duplicateFolders: (await collectAllDuplicateFolderMerges(tree)).length,
            ...computeInsights(bookmarks),
            notesCount: Object.keys(notes).filter((id) => ids.has(id) && notes[id]).length,
            tagsCount: Object.keys(tags).filter((id) => ids.has(id) && tags[id]?.length).length,
            // Unique bookmarks that still exist, so it matches the Browse list
            autoLast7d: [...autoOrganizedIds(await historyStorage.getAll())].filter((id) => ids.has(id)).length,
          },
        };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : trSync("error.readBookmarks"),
        };
      }
    }

    case "organize-bookmarks": {
      if (message.mode === "all" && !(await isPremiumActive())) {
        return await premiumRequired();
      }
      const config = await settingsStorage.get();
      if (!config) {
        return { ok: false, error: await tr("error.noProviderSettings") };
      }
      runOrganizeInBackground(message.mode);
      return { ok: true, data: { started: true } };
    }

    case "apply-suggestions":
    case "run-apply-suggestions": {
      runApplySuggestionsInBackground(message.suggestions);
      return { ok: true, data: { started: true } };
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
            error: e instanceof Error ? e.message : trSync("error.urlCheckFailed"),
          };
        }
      }
    }

    case "check-health": {
      try {
        if (!(await hasAllSites())) return { ok: false, error: await tr("error.noSiteAccess") };
        const tree = await getFullTree();
        const bookmarks = flattenBookmarks(tree);
        const healthSettings = await healthCheckSettingsStorage.get();
        const results = await checkBookmarks(
          bookmarks,
          5,
          healthSettings.timeoutMs,
        );

        const broken = results.filter(
          (r) => r.status === "broken" || r.status === "error",
        );
        await updateBadge(broken.length);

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
          error: e instanceof Error ? e.message : trSync("health.failed"),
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
          error: e instanceof Error ? e.message : trSync("error.waybackFailed"),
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
          error: e instanceof Error ? e.message : trSync("error.scanFailed"),
        };
      }
    }

    case "delete-bookmarks": {
      try {
        let deleted = 0;
        const errors: string[] = [];
        const liveIds = await getLiveBookmarkIds();
        for (const id of message.ids) {
          try {
            if (!liveIds.has(id)) continue;
            const [bm] = await browser.bookmarks.get(id);
            if (!bm) continue;
            await browser.bookmarks.remove(id);
            await historyStorage.push({
              type: "delete",
              bookmarkId: id,
              title: bm.title ?? "",
              url: bm.url,
              originalParentId: bm.parentId ?? "1",
              originalIndex: bm.index,
            });
            deleted++;
          } catch (e) {
            errors.push(`Failed to delete ${id}: ${e instanceof Error ? e.message : "unknown"}`);
          }
        }
        await dropFromHealthResults(new Set(message.ids));
        return { ok: true, data: { deleted, errors } };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : trSync("error.deleteFailed"),
        };
      }
    }

    case "move-bookmarks": {
      try {
        let moved = 0;
        const errors: string[] = [];
        const liveIds = await getLiveBookmarkIds();
        for (const id of message.ids) {
          try {
            if (!liveIds.has(id)) continue;
            const [bm] = await browser.bookmarks.get(id);
            if (!bm || bm.parentId === message.targetFolderId) continue;
            await browser.bookmarks.move(id, { parentId: message.targetFolderId });
            await historyStorage.push({
              type: "move",
              targetFolder: message.targetFolderPath,
              bookmarkId: id,
              title: bm.title ?? "",
              url: bm.url,
              originalParentId: bm.parentId ?? "1",
              originalIndex: bm.index,
            });
            moved++;
          } catch (e) {
            errors.push(`Failed to move ${id}: ${e instanceof Error ? e.message : "unknown"}`);
          }
        }
        return { ok: true, data: { moved, errors } };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : trSync("error.moveFailed"),
        };
      }
    }

    case "get-history": {
      try {
        const entries = await historyStorage.getAll();
        return { ok: true, data: { entries } };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : trSync("error.loadHistory"),
        };
      }
    }

    case "clean-empty-folders":
    case "run-clean-folders": {
      runCleanFoldersInBackground();
      return { ok: true, data: { started: true } };
    }

    case "get-clean-folders-status": {
      return { ok: true, data: await cleanFoldersOp.get() };
    }

    case "reset-clean-folders": {
      abortFlags.add("clean-folders");
      await cleanFoldersOp.reset();
      return { ok: true, message: "Operation reset" };
    }

    case "merge-folder-group": {
      try {
        const { keepId, duplicateIds } = message;
        for (const dupId of duplicateIds) {
          const children = await browser.bookmarks.getChildren(dupId);
          for (const child of children) {
            await browser.bookmarks.move(child.id, { parentId: keepId });
          }
          const [dup] = await browser.bookmarks.get(dupId).catch(() => [null]);
          if (dup) {
            await browser.bookmarks.removeTree(dupId);
          }
        }
        return { ok: true, data: { merged: duplicateIds.length } };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : trSync("dashboard.mergeFailed") };
      }
    }

    case "run-merge-folders": {
      runMergeFoldersInBackground();
      return { ok: true, data: { started: true } };
    }

    case "get-merge-folders-status": {
      return { ok: true, data: await mergeFoldersOp.get() };
    }

    case "reset-merge-folders": {
      abortFlags.add("merge-folders");
      await mergeFoldersOp.reset();
      return { ok: true, message: "Operation reset" };
    }

    case "get-auto-organize-retry-queue": {
      const queue = await autoOrganizeRetryQueue.getRetryable();
      return { ok: true, data: { count: queue.length, items: queue } };
    }

    case "clear-auto-organize-retry-queue": {
      await autoOrganizeRetryQueue.clear();
      browser.alarms.clear(AUTO_ORGANIZE_RETRY_ALARM);
      return { ok: true, message: "Retry queue cleared" };
    }

    case "retry-auto-organize-now": {
      drainAutoOrganizeRetryQueue();
      return { ok: true, message: "Retry started" };
    }

    case "search-bookmarks": {
      try {
        const results = await browser.bookmarks.search(message.query);
        const liveIds = await getLiveBookmarkIds();
        const bookmarks = results
          .filter((b) => liveIds.has(b.id))
          .map((b) => ({
            id: b.id,
            title: b.title ?? "",
            url: b.url!,
            parentId: b.parentId ?? "0",
          }));
        return { ok: true, data: { bookmarks } };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : trSync("error.searchFailed"),
        };
      }
    }

    case "generate-notes": {
      if (!(await isPremiumActive())) return await premiumRequired();
      const config = await settingsStorage.get();
      if (!config) {
        return { ok: false, error: await tr("error.noProvider") };
      }
      try {
        const bookmarkData: { id: string; title: string; url: string }[] = [];
        for (const id of message.bookmarkIds) {
          try {
            const [bm] = await browser.bookmarks.get(id);
            if (bm?.url) {
              bookmarkData.push({ id, title: bm.title ?? "", url: bm.url });
            }
          } catch { /* skip missing */ }
        }

        if (bookmarkData.length === 0) {
          return { ok: true, data: { notes: {} } };
        }

        const provider = createProvider(config);
        const aiLang = await aiLanguageOptions();
        const batches = batchBookmarks(bookmarkData, 30);
        const allNotes: Record<string, string> = {};

        for (const batch of batches) {
          const prompt = buildNotesPrompt(batch, aiLang);
          const response = await provider.chat(prompt);
          const jsonMatch = response.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            const parsed: Record<string, string> = JSON.parse(jsonMatch[0]);
            Object.assign(allNotes, parsed);
          }
        }

        await notesStorage.setBatch(allNotes);
        return { ok: true, data: { notes: allNotes } };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : trSync("error.notesFailed"),
        };
      }
    }

    case "get-notes": {
      try {
        const all = await notesStorage.getAll();
        const notes: Record<string, string> = {};
        for (const id of message.bookmarkIds) {
          if (all[id]) notes[id] = all[id];
        }
        return { ok: true, data: { notes } };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : trSync("error.loadNotes"),
        };
      }
    }

    case "set-note": {
      try {
        await notesStorage.set(message.bookmarkId, message.note);
        return { ok: true, message: "Note saved" };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : trSync("error.saveNote"),
        };
      }
    }

    case "export-health": {
      if (!(await isPremiumActive())) return await premiumRequired();
      try {
        if (!(await hasAllSites())) return { ok: false, error: await tr("error.noSiteAccess") };
        const tree = await getFullTree();
        const bookmarks = flattenBookmarks(tree);
        const healthSettings = await healthCheckSettingsStorage.get();
        const results = await checkBookmarks(bookmarks, 5, healthSettings.timeoutMs);

        const broken = results.filter(
          (r) => r.status === "broken" || r.status === "error",
        );
        await updateBadge(broken.length);

        if (message.format === "json") {
          const data = results.map((r) => ({
            title: r.bookmark.title,
            url: r.bookmark.url,
            folder: r.bookmark.parentPath,
            status: r.status,
            httpStatus: r.httpStatus ?? null,
            error: r.error ?? null,
          }));
          return { ok: true, data: { content: JSON.stringify(data, null, 2), filename: "bookmark-health.json" } };
        } else {
          const header = "Title,URL,Folder,Status,HTTP Status,Error";
          const rows = results.map((r) =>
            [r.bookmark.title, r.bookmark.url, r.bookmark.parentPath, r.status, r.httpStatus ?? "", r.error ?? ""]
              .map((v) => `"${String(v).replace(/"/g, '""')}"`)
              .join(","),
          );
          return { ok: true, data: { content: [header, ...rows].join("\n"), filename: "bookmark-health.csv" } };
        }
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : "Export failed" };
      }
    }

    case "export-duplicates": {
      if (!(await isPremiumActive())) return await premiumRequired();
      try {
        const tree = await getFullTree();
        const bookmarks = flattenBookmarks(tree);
        const groups = findDuplicates(bookmarks).filter((g) => !message.groupType || g.type === message.groupType);

        if (message.format === "json") {
          const data = groups.map((g) => ({
            type: g.type,
            normalizedUrl: g.normalizedUrl,
            bookmarks: g.bookmarks.map((b) => ({
              title: b.title,
              url: b.url,
              folder: b.parentPath,
            })),
          }));
          return { ok: true, data: { content: JSON.stringify(data, null, 2), filename: "bookmark-duplicates.json" } };
        } else {
          const header = "Group Type,Normalized URL,Title,URL,Folder";
          const rows = groups.flatMap((g) =>
            g.bookmarks.map((b) =>
              [g.type, g.normalizedUrl, b.title, b.url, b.parentPath]
                .map((v) => `"${String(v).replace(/"/g, '""')}"`)
                .join(","),
            ),
          );
          return { ok: true, data: { content: [header, ...rows].join("\n"), filename: "bookmark-duplicates.csv" } };
        }
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : "Export failed" };
      }
    }

    case "generate-tags": {
      if (!(await isPremiumActive())) return await premiumRequired();
      const config = await settingsStorage.get();
      if (!config) {
        return { ok: false, error: await tr("error.noProvider") };
      }
      try {
        const bookmarkData: { id: string; title: string; url: string }[] = [];
        for (const id of message.bookmarkIds) {
          try {
            const [bm] = await browser.bookmarks.get(id);
            if (bm?.url) {
              bookmarkData.push({ id, title: bm.title ?? "", url: bm.url });
            }
          } catch { /* skip missing */ }
        }

        if (bookmarkData.length === 0) {
          return { ok: true, data: { tags: {} } };
        }

        const existingTags = await tagStorage.getAllTags();
        const provider = createProvider(config);
        const aiLang = await aiLanguageOptions();
        const batches = batchBookmarks(bookmarkData, 30);
        const allTags: Record<string, string[]> = {};

        for (const batch of batches) {
          const prompt = buildTagsPrompt(batch, existingTags, aiLang);
          const response = await provider.chat(prompt);
          const jsonMatch = response.match(/\{[\s\S]*\}/);
          if (jsonMatch) {
            const parsed: Record<string, string[]> = JSON.parse(jsonMatch[0]);
            Object.assign(allTags, parsed);
          }
        }

        const MAX_UNIQUE_TAGS = 50;
        const allowedTags = new Set(existingTags);
        for (const tags of Object.values(allTags)) {
          for (const t of tags) allowedTags.add(t);
        }
        if (allowedTags.size > MAX_UNIQUE_TAGS) {
          const allowed = new Set(existingTags);
          const newTags = [...allowedTags].filter((t) => !allowed.has(t));
          const budget = MAX_UNIQUE_TAGS - allowed.size;
          const kept = new Set([...allowed, ...newTags.slice(0, Math.max(0, budget))]);
          for (const [id, tags] of Object.entries(allTags)) {
            allTags[id] = tags.filter((t) => kept.has(t));
          }
        }

        await tagStorage.setBatch(allTags);
        return { ok: true, data: { tags: allTags } };
      } catch (e) {
        return {
          ok: false,
          error: e instanceof Error ? e.message : trSync("error.tagsFailed"),
        };
      }
    }

    case "list-models": {
      try {
        const models = await fetchModelList(message.config);
        return { ok: true, data: { models } };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : "Failed to fetch models" };
      }
    }

    case "validate-license": {
      const result = await validateLicenseKey(message.key, __POLAR_ORG_ID__);
      if (result.valid) {
        await setLicense({
          key: message.key,
          status: "active",
          validatedAt: Date.now(),
        });
        return { ok: true, message: await tr("license.activated") };
      }
      return { ok: false, error: result.error ?? (await tr("license.invalid")) };
    }

    case "get-license-status": {
      const license = await getLicense();
      return {
        ok: true,
        data: {
          active: license?.status === "active",
          key: license?.key
            ? `${license.key.slice(0, 8)}..${license.key.slice(-4)}`
            : null,
        },
      };
    }

    case "clear-license": {
      await clearLicense();
      return { ok: true, message: await tr("license.removed") };
    }

    case "get-organize-status": {
      return { ok: true, data: await organizeOp.get() };
    }

    case "reset-organize": {
      abortFlags.add("organize");
      await organizeOp.reset();
      return { ok: true, message: "Operation reset" };
    }

    case "run-health-check": {
      runHealthCheckInBackground();
      return { ok: true, data: { started: true } };
    }

    case "get-health-status": {
      return { ok: true, data: await healthOp.get() };
    }

    case "reset-health": {
      abortFlags.add("health");
      await healthOp.reset();
      return { ok: true, message: "Operation reset" };
    }

    case "delete-all-unhealthy": {
      runBulkDeleteUnhealthyInBackground(message.statuses);
      return { ok: true, data: { started: true } };
    }

    case "replace-with-archive": {
      try {
        await browser.bookmarks.update(message.bookmarkId, { url: message.waybackUrl });
        const current = await healthOp.get();
        const updated = current.results.map((r) =>
          r.bookmarkId === message.bookmarkId
            ? { ...r, status: "alive", bookmarkUrl: message.waybackUrl, waybackUrl: null }
            : r,
        );
        const broken = updated.filter((r) => r.status === "broken" || r.status === "error");
        await updateBadge(broken.length);
        await healthOp.set({ ...current, results: updated });
        return { ok: true, message: "Bookmark URL replaced with archive" };
      } catch (e) {
        return { ok: false, error: e instanceof Error ? e.message : "Replace failed" };
      }
    }

    case "replace-all-with-archive": {
      runBulkReplaceWithArchiveInBackground(message.ids);
      return { ok: true, data: { started: true } };
    }

    case "run-generate-notes": {
      runGenerateNotesInBackground(message.regenerate === true, message.bookmarkIds);
      return { ok: true, data: { started: true } };
    }

    case "get-notes-status": {
      return { ok: true, data: await notesOp.get() };
    }

    case "reset-notes": {
      abortFlags.add("notes");
      await notesOp.reset();
      return { ok: true, message: "Operation reset" };
    }

    case "run-generate-tags": {
      runGenerateTagsInBackground(message.regenerate === true);
      return { ok: true, data: { started: true } };
    }

    case "get-tags-status": {
      return { ok: true, data: await tagsOp.get() };
    }

    case "reset-tags": {
      abortFlags.add("tags");
      await tagsOp.reset();
      return { ok: true, message: "Operation reset" };
    }

    case "run-duplicates-scan": {
      runDuplicatesScanInBackground();
      return { ok: true, data: { started: true } };
    }

    case "get-duplicates-status": {
      return { ok: true, data: await duplicatesOp.get() };
    }

    case "reset-duplicates": {
      abortFlags.add("duplicates");
      abortFlags.add("duplicates-delete");
      await duplicatesOp.reset();
      return { ok: true, message: "Operation reset" };
    }

    case "delete-all-duplicates": {
      runBulkDeleteDuplicatesInBackground(message.groupType);
      return { ok: true, data: { started: true } };
    }

    case "abort-operation": {
      abortFlags.add(message.operation);
      switch (message.operation) {
        case "organize": await organizeOp.reset(); break;
        case "apply": await organizeOp.reset(); break;
        case "health": await healthOp.reset(); break;
        case "health-delete": break;
        case "health-replace": break;
        case "notes": await notesOp.reset(); break;
        case "tags": await tagsOp.reset(); break;
        case "duplicates": await duplicatesOp.reset(); break;
        case "duplicates-delete": break;
        case "clean-folders": await cleanFoldersOp.reset(); break;
        case "merge-folders": await mergeFoldersOp.reset(); break;
      }
      return { ok: true, message: "Operation aborted" };
    }

    default:
      return { ok: false, error: "Unknown message type" };
  }
}

async function fetchModelList(config: import("~/lib/ai/types").ProviderConfig): Promise<string[]> {
  const headers: Record<string, string> = {};

  if (config.type === "anthropic") {
    if (config.apiKey) headers["x-api-key"] = config.apiKey;
    headers["anthropic-version"] = "2023-06-01";
    headers["anthropic-dangerous-direct-browser-access"] = "true";
    const res = await fetch(`${config.baseUrl}/v1/models`, { headers });
    if (!res.ok) {
      return [
        "claude-sonnet-4-20250514",
        "claude-haiku-35-20241022",
        "claude-opus-4-20250514",
      ];
    }
    const data: { data: { id: string }[] } = await res.json();
    return data.data.map((m) => m.id).sort();
  }

  if (config.type === "gemini") {
    const url = new URL(`${config.baseUrl}/v1beta/models`);
    if (config.apiKey) url.searchParams.set("key", config.apiKey);
    const res = await fetch(url.toString());
    if (!res.ok) throw new Error(`Gemini API returned ${res.status}`);
    const data: { models: { name: string }[] } = await res.json();
    return data.models
      .map((m) => m.name.replace("models/", ""))
      .filter((n) => n.startsWith("gemini"))
      .sort();
  }

  // OpenAI-compatible
  if (config.apiKey) headers["Authorization"] = `Bearer ${config.apiKey}`;
  const res = await fetch(`${config.baseUrl}/models`, { headers });
  if (!res.ok) throw new Error(`Models API returned ${res.status}`);
  const data: { data: { id: string }[] } = await res.json();
  return data.data.map((m) => m.id).sort();
}
