<script lang="ts">
  // @ts-nocheck — svelte-check misidentifies $state/$derived runes as Svelte 4 stores
  import { sendMessage } from "~/lib/messaging";
  import { t, formatDate } from "~/lib/i18n/index.svelte";
  import EmptyState from "~/components/ui/EmptyState.svelte";
  import { duplicatesOp, type DuplicatesOperation, type DuplicateGroupData, type DuplicateFolderGroupData } from "~/lib/storage/operation";
  import ConfirmBar from "~/components/ui/ConfirmBar.svelte";
  import ListToolbar from "~/components/ui/ListToolbar.svelte";
  import { matchesText, selectedAmong, toggleSelected } from "~/lib/selection";
  import { planDeletions, pruneGroups, type DuplicateType } from "~/lib/bookmarks/duplicates";
  import { toPlain } from "~/lib/plain";
  import ProBadge from "~/components/ui/ProBadge.svelte";
  import { isPro as proActive } from "~/lib/license-state.svelte";

  interface PendingConfirm {
    message: string;
    confirmLabel: string;
    destructive: boolean;
    action: () => void;
  }
  let pendingConfirm = $state<PendingConfirm | null>(null);

  let op = $state<DuplicatesOperation>({
    status: "idle",
    groups: [],
    folderGroups: [],
    deleteProgress: null,
    error: null,
    startedAt: null,
  });

  let exporting = $state(false);
  let isPro = $derived(proActive());

  const unwatch = duplicatesOp.watch((v) => { op = v; });

  async function loadStatus() {
    const res = await sendMessage({ type: "get-duplicates-status" });
    if (res.ok && "data" in res) op = res.data as DuplicatesOperation;
  }

  let isDeleting = $derived(op.status === "deleting");

  const PAGE_SIZE = 50;
  let visibleGroupCount = $state(PAGE_SIZE);

  type Filter = DuplicateType | "folder";
  let filter = $state<Filter | null>(null);
  let groupType = $derived(filter === "folder" ? undefined : (filter ?? undefined));
  let query = $state("");
  let selected = $state<Set<string>>(new Set());
  let typeGroups = $derived(filter === null ? op.groups : op.groups.filter((g) => g.type === filter));
  // A group is kept whole, so that every copy stays in view
  let shownGroups = $derived(
    typeGroups.filter((g) => g.bookmarks.some((b) => matchesText(query, b.title, b.url, b.parentPath))),
  );
  let visibleGroups = $derived(shownGroups.slice(0, visibleGroupCount));
  let visibleFolderGroupCount = $state(PAGE_SIZE);
  let shownFolderGroups = $derived(op.folderGroups.filter((g) => matchesText(query, g.name, g.parentPath)));
  let visibleFolderGroups = $derived(shownFolderGroups.slice(0, visibleFolderGroupCount));
  let ids = $derived(shownGroups.flatMap((g) => g.bookmarks.map((b) => b.id)));
  let selectedIds = $derived(selectedAmong(selected, ids));
  let emptiedGroups = $derived(op.groups.filter((g) => g.bookmarks.every((b) => selectedIds.includes(b.id))).length);
  let narrowed = $derived(query.trim() !== "" || selectedIds.length > 0);

  let summary = $derived({
    exact: op.groups.filter((g) => g.type === "exact").length,
    near: op.groups.filter((g) => g.type === "near").length,
    title: op.groups.filter((g) => g.type === "title").length,
  });
  let deletableCount = $derived(planDeletions(shownGroups).length);

  function toggleFilter(next: Filter) {
    filter = filter === next ? null : next;
    visibleGroupCount = PAGE_SIZE;
    pendingConfirm = null;
  }

  async function removeFromResults(ids: string[]) {
    op = { ...op, groups: pruneGroups(op.groups, new Set(ids)) };
    await duplicatesOp.set(toPlain(op));
  }

  async function deleteSelected() {
    const doomed = selectedIds;
    const res = await sendMessage({ type: "delete-bookmarks", ids: doomed });
    if (res.ok) {
      selected = new Set();
      await removeFromResults(doomed);
    }
  }

  async function scan() {
    filter = null;
    query = "";
    selected = new Set();
    await sendMessage({ type: "run-duplicates-scan" });
  }

  async function reset() {
    await sendMessage({ type: "reset-duplicates" });
  }

  function deleteBookmark(bookmarkId: string) {
    pendingConfirm = {
      message: t("duplicates.confirm.deleteOne"),
      confirmLabel: t("common.delete"),
      destructive: true,
      action: async () => {
        pendingConfirm = null;
        const res = await sendMessage({ type: "delete-bookmarks", ids: [bookmarkId] });
        if (res.ok) await removeFromResults([bookmarkId]);
      },
    };
  }

  function keepOnlyFirst(group: DuplicateGroupData) {
    const toDelete = group.bookmarks.slice(1).map((b) => b.id);
    pendingConfirm = {
      message: t("duplicates.confirm.keepNewest", { count: toDelete.length }),
      confirmLabel: t("duplicates.deleteRest"),
      destructive: true,
      action: async () => {
        pendingConfirm = null;
        const res = await sendMessage({ type: "delete-bookmarks", ids: toDelete });
        if (res.ok) await removeFromResults(toDelete);
      },
    };
  }

  function deleteAllDuplicates() {
    const count = deletableCount;
    if (count === 0) return;
    const type = groupType;
    pendingConfirm = {
      message: t("duplicates.confirm.deleteAll", { count, groups: t("duplicates.groupCount", { count: shownGroups.length }) }),
      confirmLabel: t("common.deleteAll"),
      destructive: true,
      action: () => { pendingConfirm = null; sendMessage({ type: "delete-all-duplicates", groupType: type }); },
    };
  }

  async function abortBulkDelete() {
    await sendMessage({ type: "abort-operation", operation: "duplicates-delete" });
  }

  function mergeFolderGroup(group: DuplicateFolderGroupData) {
    const keepId = group.folders[0].id;
    const duplicateIds = group.folders.slice(1).map((f) => f.id);
    pendingConfirm = {
      message: t("duplicates.confirm.mergeGroup", { count: duplicateIds.length, name: group.name }),
      confirmLabel: t("duplicates.merge"),
      destructive: false,
      action: async () => {
        pendingConfirm = null;
        const res = await sendMessage({ type: "merge-folder-group", keepId, duplicateIds });
        if (res.ok) {
          op = { ...op, folderGroups: op.folderGroups.filter((g) => g.folders[0].id !== keepId) };
        }
      },
    };
  }

  function mergeAllFolderGroups() {
    const totalDups = op.folderGroups.reduce((sum, g) => sum + g.folders.length - 1, 0);
    if (totalDups === 0) return;
    pendingConfirm = {
      message: t("duplicates.confirm.mergeAll", { count: totalDups, groups: t("duplicates.groupCount", { count: op.folderGroups.length }) }),
      confirmLabel: t("duplicates.mergeAll"),
      destructive: false,
      action: async () => {
        pendingConfirm = null;
        for (const group of op.folderGroups) {
          const keepId = group.folders[0].id;
          const duplicateIds = group.folders.slice(1).map((f) => f.id);
          await sendMessage({ type: "merge-folder-group", keepId, duplicateIds });
        }
        op = { ...op, folderGroups: [] };
      },
    };
  }

  async function exportReport(format: "json" | "csv") {
    exporting = true;
    const res = await sendMessage({ type: "export-duplicates", format, groupType });
    if (res.ok && "data" in res) {
      const { content, filename } = res.data as { content: string; filename: string };
      const blob = new Blob([content], { type: format === "json" ? "application/json" : "text/csv" });
      const url = URL.createObjectURL(blob);
      await browser.downloads.download({ url, filename, saveAs: true });
      URL.revokeObjectURL(url);
    }
    exporting = false;
  }

  const typeColors: Record<string, string> = {
    exact: "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300",
    near: "bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300",
    title: "bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300",
  };

  loadStatus();
</script>

<div class="fill-root space-y-4">
  {#if op.status === "idle" || op.status === "error"}
    <EmptyState variant="duplicates" message={t("duplicates.intro")}>
      <button
      onclick={scan}
      class="w-full px-4 py-2 text-sm font-medium rounded-md bg-indigo-600 text-white hover:bg-indigo-700"
    >
      {t("duplicates.scan")}
    </button>
    </EmptyState>
    {#if op.error}
      <div class="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/30 p-3 rounded-md space-y-1">
        <p class="font-medium">{t("duplicates.scanFailed")}</p>
        <p class="text-xs break-words">{op.error}</p>
      </div>
    {/if}
  {:else if op.status === "running"}
    <div class="flex flex-col items-center py-8 space-y-3">
      <div class="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
      <p class="text-sm text-gray-500 dark:text-gray-400">{t("duplicates.scanning")}</p>
    </div>
  {:else}
    <div class="grid grid-cols-4 gap-2 text-center">
      <button
        onclick={() => toggleFilter("exact")}
        aria-pressed={filter === "exact"}
        class="bg-red-50 dark:bg-red-900/30 rounded p-2 hover:ring-1 ring-red-300 dark:ring-red-700 aria-pressed:ring-2 {filter && filter !== "exact" ? 'opacity-50' : ''}"
      >
        <span class="block text-lg font-bold text-red-700 dark:text-red-400">{summary.exact}</span>
        <span class="block text-[10px] text-red-600 dark:text-red-500">{t("duplicates.type.exact")}</span>
      </button>
      <button
        onclick={() => toggleFilter("near")}
        aria-pressed={filter === "near"}
        class="bg-amber-50 dark:bg-amber-900/30 rounded p-2 hover:ring-1 ring-amber-300 dark:ring-amber-700 aria-pressed:ring-2 {filter && filter !== "near" ? 'opacity-50' : ''}"
      >
        <span class="block text-lg font-bold text-amber-700 dark:text-amber-400">{summary.near}</span>
        <span class="block text-[10px] text-amber-600 dark:text-amber-500">{t("duplicates.type.near")}</span>
      </button>
      <button
        onclick={() => toggleFilter("title")}
        aria-pressed={filter === "title"}
        class="bg-blue-50 dark:bg-blue-900/30 rounded p-2 hover:ring-1 ring-blue-300 dark:ring-blue-700 aria-pressed:ring-2 {filter && filter !== "title" ? 'opacity-50' : ''}"
      >
        <span class="block text-lg font-bold text-blue-700 dark:text-blue-400">{summary.title}</span>
        <span class="block text-[10px] text-blue-600 dark:text-blue-500">{t("duplicates.summary.title")}</span>
      </button>
      <button
        onclick={() => toggleFilter("folder")}
        aria-pressed={filter === "folder"}
        class="bg-purple-50 dark:bg-purple-900/30 rounded p-2 hover:ring-1 ring-purple-300 dark:ring-purple-700 aria-pressed:ring-2 {filter && filter !== "folder" ? 'opacity-50' : ''}"
      >
        <span class="block text-lg font-bold text-purple-700 dark:text-purple-400">{op.folderGroups.length}</span>
        <span class="block text-[10px] text-purple-600 dark:text-purple-500">{t("duplicates.summary.folders")}</span>
      </button>
    </div>
    {#if filter}
      <button onclick={() => toggleFilter(filter!)} class="text-xs text-indigo-600 dark:text-indigo-400 hover:underline">
        {t("duplicates.showAll")}
      </button>
    {/if}

    {#if (filter !== "folder" && deletableCount > 0) || isDeleting}
      <div class="flex items-center justify-between">
        <p class="text-xs text-gray-500 dark:text-gray-400">
          {#if isDeleting && op.deleteProgress}
            {t("duplicates.deleting", { current: op.deleteProgress.current, total: op.deleteProgress.total })}
          {:else}
            {t("duplicates.found", { count: deletableCount, groups: t("duplicates.groupCount", { count: shownGroups.length }) })}
          {/if}
        </p>
        {#if !isDeleting}
          <div class="flex gap-1">
            <button
              onclick={() => isPro && exportReport("csv")}
              disabled={exporting}
              aria-disabled={!isPro}
              title={isPro ? undefined : t("pro.requiredTitle")}
              class="px-2 py-1 text-[10px] rounded border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-400 {isPro ? 'hover:bg-gray-100 dark:hover:bg-gray-800' : 'opacity-50 cursor-not-allowed'} disabled:opacity-50"
            >CSV{#if !isPro}<ProBadge />{/if}</button>
            <button
              onclick={() => isPro && exportReport("json")}
              disabled={exporting}
              aria-disabled={!isPro}
              title={isPro ? undefined : t("pro.requiredTitle")}
              class="px-2 py-1 text-[10px] rounded border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-400 {isPro ? 'hover:bg-gray-100 dark:hover:bg-gray-800' : 'opacity-50 cursor-not-allowed'} disabled:opacity-50"
            >JSON{#if !isPro}<ProBadge />{/if}</button>
          </div>
        {/if}
      </div>

      {#if isDeleting && op.deleteProgress}
        <div class="space-y-2">
          <div class="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-1.5">
            <div
              class="bg-red-500 h-1.5 rounded-full transition-all duration-300"
              style="width: {op.deleteProgress.total > 0 ? (op.deleteProgress.current / op.deleteProgress.total) * 100 : 0}%"
            ></div>
          </div>
          <button
            onclick={abortBulkDelete}
            class="w-full px-3 py-2 text-sm font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
          >
            {t("common.stop")}
          </button>
        </div>
      {:else if pendingConfirm}
        <ConfirmBar
          message={pendingConfirm.message}
          confirmLabel={pendingConfirm.confirmLabel}
          destructive={pendingConfirm.destructive}
          onconfirm={pendingConfirm.action}
          oncancel={() => (pendingConfirm = null)}
        />
      {:else}
        <button
          onclick={deleteAllDuplicates}
          hidden={narrowed}
          class="w-full px-4 py-2 text-sm font-medium rounded-md border border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30"
        >
          {groupType ? t("duplicates.deleteTypeBtn", { type: t(`duplicates.type.${groupType}`) }) : t("duplicates.deleteAllBtn")}
        </button>
      {/if}
    {/if}

    <ListToolbar
      bind:query
      bind:selected
      ids={filter === "folder" ? null : ids}
      disabled={isDeleting}
      actions={[{
        id: "delete",
        label: t("common.delete"),
        tone: "danger",
        confirm: emptiedGroups > 0
          ? t("duplicates.confirm.deleteSelectedAll", { count: selectedIds.length, groups: t("duplicates.groupCount", { count: emptiedGroups }) })
          : t("list.confirmDelete", { count: selectedIds.length }),
        run: deleteSelected,
      }]}
    />

    {#if filter !== "folder"}
    <div class="fill-list max-h-[300px] overflow-y-auto space-y-3">
      {#each visibleGroups as group}
        <div class="border border-gray-200 dark:border-gray-700 rounded-lg p-3">
          <div class="flex items-center justify-between mb-2">
            <span class="px-1.5 py-0.5 rounded text-[10px] font-medium {typeColors[group.type]}">
              {t(`duplicates.type.${group.type}`)}
            </span>
            {#if group.type === "exact" && !isDeleting}
              <button
                onclick={() => keepOnlyFirst(group)}
                class="text-[10px] text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300"
              >
                {t("duplicates.keepNewest")}
              </button>
            {/if}
          </div>
          {#each group.bookmarks as bookmark, bi}
            <div
              class="flex items-start justify-between gap-2 py-1 {bi > 0
                ? 'border-t border-gray-100 dark:border-gray-700'
                : ''}"
            >
              <input
                type="checkbox"
                class="mt-1"
                aria-label={t("list.selectOne", { title: bookmark.title || bookmark.url })}
                checked={selected.has(bookmark.id)}
                onchange={() => (selected = toggleSelected(selected, bookmark.id))}
              />
              <div class="min-w-0 flex-1">
                <p class="text-sm text-gray-900 dark:text-gray-100 truncate">
                  {bookmark.title}
                  {#if bi === 0}
                    <span class="ml-1 px-1 py-0.5 text-[9px] font-bold rounded bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-400">{t("duplicates.newest")}</span>
                  {/if}
                </p>
                <p class="text-xs text-gray-500 dark:text-gray-400 truncate">{bookmark.url}</p>
                <p class="text-[10px] text-gray-500 dark:text-gray-400">
                  {bookmark.parentPath}{#if bookmark.dateAdded} &middot; {formatDate(bookmark.dateAdded)}{/if}
                </p>
              </div>
              {#if bi > 0 && !isDeleting}
                <button
                  onclick={() => deleteBookmark(bookmark.id)}
                  class="shrink-0 px-2 py-1 text-[10px] rounded border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30"
                >
                  {t("common.delete")}
                </button>
              {/if}
            </div>
          {/each}
        </div>
      {/each}
      {#if shownGroups.length === 0}
        {#if query}
          <EmptyState variant="empty" title={t("list.noMatch")} />
        {:else}
          <EmptyState variant="success" title={t("duplicates.none")} />
        {/if}
      {/if}
      {#if visibleGroupCount < shownGroups.length}
        <button
          onclick={() => (visibleGroupCount += PAGE_SIZE)}
          class="w-full py-2 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-md"
        >
          {t("duplicates.showMoreGroups", { count: shownGroups.length - visibleGroupCount })}
        </button>
      {/if}
    </div>
    {/if}

    {#if op.folderGroups.length > 0 && (filter === null || filter === "folder")}
      <div class="border-t border-gray-200 dark:border-gray-700 pt-4">
        <div class="flex items-center justify-between mb-2">
          <h3 class="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
            {t("duplicates.foldersHeading", { count: op.folderGroups.length })}
          </h3>
          {#if !isDeleting && !query}
            <button
              onclick={mergeAllFolderGroups}
              class="text-[10px] font-medium text-purple-600 dark:text-purple-400 hover:underline"
            >
              {t("duplicates.mergeAll")}
            </button>
          {/if}
        </div>

        <div class="max-h-[200px] overflow-y-auto space-y-3">
          {#each visibleFolderGroups as group}
            <div class="border border-purple-200 dark:border-purple-800 rounded-lg p-3">
              <div class="flex items-center justify-between mb-2">
                <div>
                  <span class="px-1.5 py-0.5 rounded text-[10px] font-medium bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300">
                    {t("duplicates.folderBadge")}
                  </span>
                  <span class="ml-1 text-xs font-medium text-gray-700 dark:text-gray-300">"{group.name}"</span>
                </div>
                {#if !isDeleting}
                  <button
                    onclick={() => mergeFolderGroup(group)}
                    class="text-[10px] text-purple-600 dark:text-purple-400 hover:text-purple-800 dark:hover:text-purple-300"
                  >
                    {t("duplicates.mergeIntoFirst")}
                  </button>
                {/if}
              </div>
              {#if group.parentPath}
                <p class="text-[10px] text-gray-500 dark:text-gray-400 mb-1">{t("duplicates.in", { path: group.parentPath })}</p>
              {/if}
              {#each group.folders as folder, bi}
                <div
                  class="flex items-center justify-between gap-2 py-1 {bi > 0
                    ? 'border-t border-gray-100 dark:border-gray-700'
                    : ''}"
                >
                  <div class="min-w-0 flex-1">
                    <p class="text-sm text-gray-900 dark:text-gray-100">
                      {folder.title}
                      {#if bi === 0}
                        <span class="ml-1 px-1 py-0.5 text-[9px] font-bold rounded bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-400">{t("duplicates.keep")}</span>
                      {/if}
                    </p>
                    <p class="text-[10px] text-gray-500 dark:text-gray-400">
                      {t("duplicates.items", { count: folder.childCount })}{#if folder.dateAdded} &middot; {formatDate(folder.dateAdded)}{/if}
                    </p>
                  </div>
                </div>
              {/each}
            </div>
          {/each}
          {#if visibleFolderGroupCount < shownFolderGroups.length}
            <button
              onclick={() => (visibleFolderGroupCount += PAGE_SIZE)}
              class="w-full py-2 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-md"
            >
              {t("duplicates.showMoreFolderGroups", { count: shownFolderGroups.length - visibleFolderGroupCount })}
            </button>
          {/if}
        </div>
      </div>
    {/if}

    {#if filter === "folder" && op.folderGroups.length === 0}
      <EmptyState variant="success" title={t("dashboard.noDuplicateFolders")} />
    {:else if filter === null && op.groups.length === 0 && op.folderGroups.length === 0}
      <EmptyState variant="success" title={t("duplicates.clean")} />
    {/if}

    <button
      onclick={reset}
      disabled={isDeleting}
      class="w-full px-3 py-2 text-sm font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50"
    >
      {t("common.back")}
    </button>
  {/if}
</div>
