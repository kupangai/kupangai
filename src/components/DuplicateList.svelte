<script lang="ts">
  // @ts-nocheck — svelte-check misidentifies $state/$derived runes as Svelte 4 stores
  import { sendMessage } from "~/lib/messaging";
  import { duplicatesOp, type DuplicatesOperation, type DuplicateGroupData } from "~/lib/storage/operation";

  let op = $state<DuplicatesOperation>({
    status: "idle",
    groups: [],
    error: null,
    startedAt: null,
  });

  let exporting = $state(false);

  const unwatch = duplicatesOp.watch((v) => { op = v; });

  async function loadStatus() {
    const res = await sendMessage({ type: "get-duplicates-status" });
    if (res.ok && "data" in res) op = res.data as DuplicatesOperation;
  }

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

  async function deleteBookmark(groupIndex: number, bookmarkId: string) {
    if (!confirm("Delete this bookmark? This cannot be undone.")) return;
    const res = await sendMessage({
      type: "delete-bookmarks",
      ids: [bookmarkId],
    });
    if (res.ok) {
      const newGroups = op.groups
        .map((g, i) => {
          if (i !== groupIndex) return g;
          return {
            ...g,
            bookmarks: g.bookmarks.filter((b) => b.id !== bookmarkId),
          };
        })
        .filter((g) => g.bookmarks.length > 1);
      op = { ...op, groups: newGroups };
    }
  }

  async function keepOnlyFirst(groupIndex: number) {
    const group = op.groups[groupIndex];
    const toDelete = group.bookmarks.slice(1).map((b) => b.id);
    if (!confirm(`Delete ${toDelete.length} duplicate bookmark${toDelete.length > 1 ? "s" : ""} and keep only the first? This cannot be undone.`)) return;
    const res = await sendMessage({
      type: "delete-bookmarks",
      ids: toDelete,
    });
    if (res.ok) {
      op = { ...op, groups: op.groups.filter((_, i) => i !== groupIndex) };
    }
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

  const typeColors: Record<string, string> = {
    exact: "bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-300",
    near: "bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300",
    title: "bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300",
  };

  loadStatus();
</script>

<div class="space-y-4">
  {#if op.status === "idle" || op.status === "error"}
    <p class="text-sm text-gray-600 dark:text-gray-400">
      Find duplicate bookmarks pointing to the same or similar URLs.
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
    <div class="grid grid-cols-3 gap-2 text-center">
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
    </div>

    {#if summary.total > 0}
      <div class="flex items-center justify-between">
        <p class="text-xs text-gray-500 dark:text-gray-400">
          {summary.total} duplicate bookmarks found across {op.groups.length} groups
        </p>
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
      </div>
    {/if}

    <div class="max-h-[300px] overflow-y-auto space-y-3">
      {#each op.groups as group, gi}
        <div class="border border-gray-200 dark:border-gray-700 rounded-lg p-3">
          <div class="flex items-center justify-between mb-2">
            <span class="px-1.5 py-0.5 rounded text-[10px] font-medium {typeColors[group.type]}">
              {typeLabels[group.type]}
            </span>
            {#if group.type === "exact"}
              <button
                onclick={() => keepOnlyFirst(gi)}
                class="text-[10px] text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300"
              >
                Keep first, delete rest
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
                <p class="text-sm text-gray-900 dark:text-gray-100 truncate">{bookmark.title}</p>
                <p class="text-xs text-gray-400 dark:text-gray-500 truncate">{bookmark.url}</p>
                <p class="text-[10px] text-gray-400 dark:text-gray-500">{bookmark.parentPath}</p>
              </div>
              {#if bi > 0}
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
          No duplicates found!
        </p>
      {/if}
    </div>

    <button
      onclick={reset}
      class="w-full px-3 py-2 text-sm font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
    >
      Back
    </button>
  {/if}
</div>
