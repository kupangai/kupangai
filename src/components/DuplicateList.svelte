<script lang="ts">
  // @ts-nocheck — svelte-check misidentifies $state/$derived runes as Svelte 4 stores
  import { sendMessage } from "~/lib/messaging";
  import { duplicatesOp, type DuplicatesOperation, type DuplicateGroupData, type DuplicateFolderGroupData } from "~/lib/storage/operation";
  import ConfirmBar from "~/components/ui/ConfirmBar.svelte";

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

  const unwatch = duplicatesOp.watch((v) => { op = v; });

  async function loadStatus() {
    const res = await sendMessage({ type: "get-duplicates-status" });
    if (res.ok && "data" in res) op = res.data as DuplicatesOperation;
  }

  let isDeleting = $derived(op.status === "deleting");

  const PAGE_SIZE = 50;
  let visibleGroupCount = $state(PAGE_SIZE);
  let visibleGroups = $derived(op.groups.slice(0, visibleGroupCount));
  let visibleFolderGroupCount = $state(PAGE_SIZE);
  let visibleFolderGroups = $derived(op.folderGroups.slice(0, visibleFolderGroupCount));

  let summary = $derived({
    exact: op.groups.filter((g) => g.type === "exact").length,
    near: op.groups.filter((g) => g.type === "near").length,
    title: op.groups.filter((g) => g.type === "title").length,
    total: op.groups.reduce((sum, g) => sum + g.bookmarks.length - 1, 0),
  });

  async function scan() {
    await sendMessage({ type: "run-duplicates-scan" });
  }

  async function reset() {
    await sendMessage({ type: "reset-duplicates" });
  }

  function deleteBookmark(groupIndex: number, bookmarkId: string) {
    pendingConfirm = {
      message: "Delete this bookmark? This cannot be undone.",
      confirmLabel: "Delete",
      destructive: true,
      action: async () => {
        pendingConfirm = null;
        const res = await sendMessage({ type: "delete-bookmarks", ids: [bookmarkId] });
        if (res.ok) {
          const newGroups = op.groups
            .map((g, i) => {
              if (i !== groupIndex) return g;
              return { ...g, bookmarks: g.bookmarks.filter((b) => b.id !== bookmarkId) };
            })
            .filter((g) => g.bookmarks.length > 1);
          op = { ...op, groups: newGroups };
        }
      },
    };
  }

  function keepOnlyFirst(groupIndex: number) {
    const group = op.groups[groupIndex];
    const toDelete = group.bookmarks.slice(1).map((b) => b.id);
    pendingConfirm = {
      message: `Delete ${toDelete.length} duplicate bookmark${toDelete.length > 1 ? "s" : ""} and keep only the newest?`,
      confirmLabel: "Delete Rest",
      destructive: true,
      action: async () => {
        pendingConfirm = null;
        const res = await sendMessage({ type: "delete-bookmarks", ids: toDelete });
        if (res.ok) {
          op = { ...op, groups: op.groups.filter((_, i) => i !== groupIndex) };
        }
      },
    };
  }

  function deleteAllDuplicates() {
    const count = op.groups.reduce((sum, g) => sum + g.bookmarks.length - 1, 0);
    if (count === 0) return;
    pendingConfirm = {
      message: `Delete ${count} duplicate bookmarks across ${op.groups.length} groups, keeping the newest in each?`,
      confirmLabel: "Delete All",
      destructive: true,
      action: () => { pendingConfirm = null; sendMessage({ type: "delete-all-duplicates" }); },
    };
  }

  async function abortBulkDelete() {
    await sendMessage({ type: "abort-operation", operation: "duplicates-delete" });
  }

  function mergeFolderGroup(groupIndex: number) {
    const group = op.folderGroups[groupIndex];
    const keepId = group.folders[0].id;
    const duplicateIds = group.folders.slice(1).map((f) => f.id);
    pendingConfirm = {
      message: `Merge ${duplicateIds.length} duplicate "${group.name}" folder${duplicateIds.length > 1 ? "s" : ""} into the original?`,
      confirmLabel: "Merge",
      destructive: false,
      action: async () => {
        pendingConfirm = null;
        const res = await sendMessage({ type: "merge-folder-group", keepId, duplicateIds });
        if (res.ok) {
          op = { ...op, folderGroups: op.folderGroups.filter((_, i) => i !== groupIndex) };
        }
      },
    };
  }

  function mergeAllFolderGroups() {
    const totalDups = op.folderGroups.reduce((sum, g) => sum + g.folders.length - 1, 0);
    if (totalDups === 0) return;
    pendingConfirm = {
      message: `Merge all ${totalDups} duplicate folders across ${op.folderGroups.length} groups?`,
      confirmLabel: "Merge All",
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
    const res = await sendMessage({ type: "export-duplicates", format });
    if (res.ok && "data" in res) {
      const { content, filename } = res.data as { content: string; filename: string };
      const blob = new Blob([content], { type: format === "json" ? "application/json" : "text/csv" });
      const url = URL.createObjectURL(blob);
      await browser.downloads.download({ url, filename, saveAs: true });
      URL.revokeObjectURL(url);
    }
    exporting = false;
  }

  const typeLabels: Record<string, string> = {
    exact: "Exact",
    near: "Near",
    title: "Title match",
  };

  function formatDate(ts?: number): string {
    if (!ts) return "";
    return new Date(ts).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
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
    <p class="text-sm text-gray-600 dark:text-gray-400">
      Find duplicate bookmarks and folders.
    </p>
    <button
      onclick={scan}
      class="w-full px-4 py-2 text-sm font-medium rounded-md bg-indigo-600 text-white hover:bg-indigo-700"
    >
      Scan for Duplicates
    </button>
    {#if op.error}
      <div class="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/30 p-3 rounded-md space-y-1">
        <p class="font-medium">Scan failed</p>
        <p class="text-xs break-words">{op.error}</p>
      </div>
    {/if}
  {:else if op.status === "running"}
    <div class="flex flex-col items-center py-8 space-y-3">
      <div class="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
      <p class="text-sm text-gray-500 dark:text-gray-400">Scanning for duplicates...</p>
    </div>
  {:else}
    <div class="grid grid-cols-4 gap-2 text-center">
      <div class="bg-red-50 dark:bg-red-900/30 rounded p-2">
        <p class="text-lg font-bold text-red-700 dark:text-red-400">{summary.exact}</p>
        <p class="text-[10px] text-red-600 dark:text-red-500">Exact</p>
      </div>
      <div class="bg-amber-50 dark:bg-amber-900/30 rounded p-2">
        <p class="text-lg font-bold text-amber-700 dark:text-amber-400">{summary.near}</p>
        <p class="text-[10px] text-amber-600 dark:text-amber-500">Near</p>
      </div>
      <div class="bg-blue-50 dark:bg-blue-900/30 rounded p-2">
        <p class="text-lg font-bold text-blue-700 dark:text-blue-400">{summary.title}</p>
        <p class="text-[10px] text-blue-600 dark:text-blue-500">Title</p>
      </div>
      <div class="bg-purple-50 dark:bg-purple-900/30 rounded p-2">
        <p class="text-lg font-bold text-purple-700 dark:text-purple-400">{op.folderGroups.length}</p>
        <p class="text-[10px] text-purple-600 dark:text-purple-500">Folders</p>
      </div>
    </div>

    {#if summary.total > 0 || isDeleting}
      <div class="flex items-center justify-between">
        <p class="text-xs text-gray-500 dark:text-gray-400">
          {#if isDeleting && op.deleteProgress}
            Deleting duplicates... {op.deleteProgress.current}/{op.deleteProgress.total}
          {:else}
            {summary.total} duplicate bookmarks found across {op.groups.length} groups
          {/if}
        </p>
        {#if !isDeleting}
          <div class="flex gap-1">
            <button
              onclick={() => exportReport("csv")}
              disabled={exporting}
              class="px-2 py-1 text-[10px] rounded border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-50"
            >CSV</button>
            <button
              onclick={() => exportReport("json")}
              disabled={exporting}
              class="px-2 py-1 text-[10px] rounded border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-50"
            >JSON</button>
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
            Stop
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
          class="w-full px-4 py-2 text-sm font-medium rounded-md border border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30"
        >
          Delete All Duplicates (keep newest in each group)
        </button>
      {/if}
    {/if}

    <div class="fill-list max-h-[300px] overflow-y-auto space-y-3">
      {#each visibleGroups as group, gi}
        <div class="border border-gray-200 dark:border-gray-700 rounded-lg p-3">
          <div class="flex items-center justify-between mb-2">
            <span class="px-1.5 py-0.5 rounded text-[10px] font-medium {typeColors[group.type]}">
              {typeLabels[group.type]}
            </span>
            {#if group.type === "exact" && !isDeleting}
              <button
                onclick={() => keepOnlyFirst(gi)}
                class="text-[10px] text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300"
              >
                Keep newest, delete rest
              </button>
            {/if}
          </div>
          {#each group.bookmarks as bookmark, bi}
            <div
              class="flex items-start justify-between gap-2 py-1 {bi > 0
                ? 'border-t border-gray-100 dark:border-gray-700'
                : ''}"
            >
              <div class="min-w-0 flex-1">
                <p class="text-sm text-gray-900 dark:text-gray-100 truncate">
                  {bookmark.title}
                  {#if bi === 0}
                    <span class="ml-1 px-1 py-0.5 text-[9px] font-bold rounded bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-400">Newest</span>
                  {/if}
                </p>
                <p class="text-xs text-gray-400 dark:text-gray-500 truncate">{bookmark.url}</p>
                <p class="text-[10px] text-gray-400 dark:text-gray-500">
                  {bookmark.parentPath}{#if bookmark.dateAdded} &middot; {formatDate(bookmark.dateAdded)}{/if}
                </p>
              </div>
              {#if bi > 0 && !isDeleting}
                <button
                  onclick={() => deleteBookmark(gi, bookmark.id)}
                  class="shrink-0 px-2 py-1 text-[10px] rounded border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30"
                >
                  Delete
                </button>
              {/if}
            </div>
          {/each}
        </div>
      {/each}
      {#if op.groups.length === 0}
        <p class="text-sm text-gray-400 dark:text-gray-500 text-center py-4">
          No duplicate bookmarks found.
        </p>
      {/if}
      {#if visibleGroupCount < op.groups.length}
        <button
          onclick={() => (visibleGroupCount += PAGE_SIZE)}
          class="w-full py-2 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-md"
        >
          Show more groups ({op.groups.length - visibleGroupCount} remaining)
        </button>
      {/if}
    </div>

    {#if op.folderGroups.length > 0}
      <div class="border-t border-gray-200 dark:border-gray-700 pt-4">
        <div class="flex items-center justify-between mb-2">
          <h3 class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
            Duplicate Folders ({op.folderGroups.length})
          </h3>
          {#if !isDeleting}
            <button
              onclick={mergeAllFolderGroups}
              class="text-[10px] font-medium text-purple-600 dark:text-purple-400 hover:underline"
            >
              Merge All
            </button>
          {/if}
        </div>

        <div class="max-h-[200px] overflow-y-auto space-y-3">
          {#each visibleFolderGroups as group, fi}
            <div class="border border-purple-200 dark:border-purple-800 rounded-lg p-3">
              <div class="flex items-center justify-between mb-2">
                <div>
                  <span class="px-1.5 py-0.5 rounded text-[10px] font-medium bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300">
                    Folder
                  </span>
                  <span class="ml-1 text-xs font-medium text-gray-700 dark:text-gray-300">"{group.name}"</span>
                </div>
                {#if !isDeleting}
                  <button
                    onclick={() => mergeFolderGroup(fi)}
                    class="text-[10px] text-purple-600 dark:text-purple-400 hover:text-purple-800 dark:hover:text-purple-300"
                  >
                    Merge into first
                  </button>
                {/if}
              </div>
              {#if group.parentPath}
                <p class="text-[10px] text-gray-400 dark:text-gray-500 mb-1">in {group.parentPath}</p>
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
                        <span class="ml-1 px-1 py-0.5 text-[9px] font-bold rounded bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-400">Keep</span>
                      {/if}
                    </p>
                    <p class="text-[10px] text-gray-400 dark:text-gray-500">
                      {folder.childCount} item{folder.childCount !== 1 ? "s" : ""}{#if folder.dateAdded} &middot; {formatDate(folder.dateAdded)}{/if}
                    </p>
                  </div>
                </div>
              {/each}
            </div>
          {/each}
          {#if visibleFolderGroupCount < op.folderGroups.length}
            <button
              onclick={() => (visibleFolderGroupCount += PAGE_SIZE)}
              class="w-full py-2 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-md"
            >
              Show more folder groups ({op.folderGroups.length - visibleFolderGroupCount} remaining)
            </button>
          {/if}
        </div>
      </div>
    {/if}

    {#if op.groups.length === 0 && op.folderGroups.length === 0}
      <p class="text-sm text-gray-400 dark:text-gray-500 text-center py-2">
        Everything looks clean!
      </p>
    {/if}

    <button
      onclick={reset}
      disabled={isDeleting}
      class="w-full px-3 py-2 text-sm font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50"
    >
      Back
    </button>
  {/if}
</div>
