<script lang="ts">
  import { sendMessage } from "~/lib/messaging";
  import { t, formatDate } from "~/lib/i18n/index.svelte";
  import EmptyState from "~/components/ui/EmptyState.svelte";
  import ConfirmBar from "~/components/ui/ConfirmBar.svelte";
  import { autoOrganizedIds, filterBookmarks, sortBookmarks, type BrowseFilter, type BrowseSort } from "~/lib/bookmarks/insights";
  import type { FlatBookmark, FolderNode } from "~/lib/bookmarks/tree";
  import type { ActionEntry } from "~/lib/storage/history";

  let { filter, onback }: { filter: BrowseFilter; onback: () => void } = $props();

  const PAGE_SIZE = 50;

  let all = $state<FlatBookmark[]>([]);
  let folders = $state<{ id: string; path: string }[]>([]);
  let autoIds = $state<Set<string>>(new Set());
  let loading = $state(true);
  let error = $state("");
  let sort = $state<BrowseSort>("oldest");
  let visibleCount = $state(PAGE_SIZE);
  let selected = $state<Set<string>>(new Set());
  let confirmingDelete = $state(false);
  let moveTarget = $state("");
  let busy = $state(false);

  let title = $derived(
    filter.kind === "older2y" ? t("browse.title.older2y")
    : filter.kind === "recent30" ? t("browse.title.recent30")
    : filter.kind === "auto7d" ? t("browse.title.auto7d")
    : filter.kind === "folder" ? filter.path
    : filter.domain,
  );
  let matches = $derived(sortBookmarks(filterBookmarks(all, filter, Date.now(), autoIds), sort));
  let visible = $derived(matches.slice(0, visibleCount));
  let allSelected = $derived(matches.length > 0 && selected.size === matches.length);

  function flattenFolders(nodes: FolderNode[], out: { id: string; path: string }[] = []) {
    for (const n of nodes) {
      if (n.path) out.push({ id: n.id, path: n.path });
      flattenFolders(n.children, out);
    }
    return out;
  }

  async function load() {
    const res = await sendMessage({ type: "get-bookmark-tree" });
    if (res.ok && "data" in res) {
      const data = res.data as { bookmarks: FlatBookmark[]; folders: FolderNode[] };
      all = data.bookmarks;
      folders = flattenFolders(data.folders);
    } else {
      error = "error" in res ? (res.error as string) : "";
    }
    if (filter.kind === "auto7d") {
      const h = await sendMessage({ type: "get-history" });
      if (h.ok && "data" in h) {
        autoIds = autoOrganizedIds((h.data as { entries: ActionEntry[] }).entries);
      }
    }
    loading = false;
  }

  function toggle(id: string) {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    selected = next;
  }

  function toggleAll() {
    selected = allSelected ? new Set() : new Set(matches.map((b) => b.id));
  }

  async function deleteIds(ids: string[]) {
    busy = true;
    confirmingDelete = false;
    const res = await sendMessage({ type: "delete-bookmarks", ids });
    if (!res.ok) error = "error" in res ? (res.error as string) : "";
    selected = new Set();
    await load();
    busy = false;
  }

  async function moveSelected() {
    const target = folders.find((f) => f.id === moveTarget);
    if (!target) return;
    busy = true;
    const res = await sendMessage({
      type: "move-bookmarks",
      ids: [...selected],
      targetFolderId: target.id,
      targetFolderPath: target.path,
    });
    if (!res.ok) error = "error" in res ? (res.error as string) : "";
    selected = new Set();
    moveTarget = "";
    await load();
    busy = false;
  }

  $effect(() => {
    // Reset paging and selection when the filter or sort changes
    void filter;
    void sort;
    visibleCount = PAGE_SIZE;
    selected = new Set();
  });

  load();
</script>

<div class="fill-root space-y-3">
  <div class="flex items-center gap-2">
    <button
      onclick={onback}
      class="px-2 py-1 text-xs font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
    >
      &larr; {t("common.back")}
    </button>
    <div class="min-w-0">
      <h2 class="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate" {title}>{title}</h2>
      {#if !loading}
        <p class="text-[11px] text-gray-500 dark:text-gray-400">{t("browse.count", { count: matches.length })}</p>
      {/if}
    </div>
    <select
      bind:value={sort}
      aria-label={t("browse.sortLabel")}
      class="ml-auto text-xs rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 px-1.5 py-1"
    >
      <option value="oldest">{t("browse.sort.oldest")}</option>
      <option value="newest">{t("browse.sort.newest")}</option>
      <option value="title">{t("browse.sort.title")}</option>
    </select>
  </div>

  {#if error}
    <p class="text-xs text-red-600 dark:text-red-400 break-words">{error}</p>
  {/if}

  {#if loading}
    <div class="flex flex-col items-center py-8 space-y-3">
      <div class="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
      <p class="text-sm text-gray-500 dark:text-gray-400">{t("browse.loading")}</p>
    </div>
  {:else if matches.length === 0}
    <EmptyState variant="empty" title={t("browse.empty")} />
  {:else}
    <div class="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
      <label class="flex items-center gap-1.5 cursor-pointer">
        <input type="checkbox" checked={allSelected} onchange={toggleAll} />
        {t("browse.selectAll", { count: matches.length })}
      </label>
      {#if selected.size > 0}
        <span class="ml-auto font-medium">{t("browse.selected", { count: selected.size })}</span>
      {/if}
    </div>

    {#if selected.size > 0}
      {#if confirmingDelete}
        <ConfirmBar
          message={t("browse.confirmDelete", { count: selected.size })}
          confirmLabel={t("common.delete")}
          onconfirm={() => deleteIds([...selected])}
          oncancel={() => (confirmingDelete = false)}
        />
      {:else}
        <div class="flex items-center gap-2">
          <button
            onclick={() => (confirmingDelete = true)}
            disabled={busy}
            class="px-3 py-1.5 text-xs font-medium rounded-md bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
          >
            {t("common.delete")}
          </button>
          <select
            bind:value={moveTarget}
            aria-label={t("browse.moveTo")}
            class="flex-1 min-w-0 text-xs rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 px-1.5 py-1.5"
          >
            <option value="">{t("browse.moveTo")}</option>
            {#each folders as f}
              <option value={f.id}>{f.path}</option>
            {/each}
          </select>
          <button
            onclick={moveSelected}
            disabled={busy || !moveTarget}
            class="px-3 py-1.5 text-xs font-medium rounded-md bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {t("browse.move")}
          </button>
        </div>
      {/if}
    {/if}

    <div class="fill-list max-h-[340px] overflow-y-auto space-y-1">
      {#each visible as b (b.id)}
        <div class="flex items-start gap-2 p-2 rounded-md bg-gray-50 dark:bg-gray-800">
          <input
            type="checkbox"
            class="mt-1"
            aria-label={t("browse.selectOne", { title: b.title || b.url })}
            checked={selected.has(b.id)}
            onchange={() => toggle(b.id)}
          />
          <div class="min-w-0 flex-1">
            <a
              href={b.url}
              target="_blank"
              rel="noopener noreferrer"
              class="block text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline truncate"
              title={b.url}
            >
              {b.title || b.url}
            </a>
            <p class="text-[10px] text-gray-500 dark:text-gray-400 truncate">
              {b.parentPath}{b.dateAdded ? ` · ${formatDate(b.dateAdded)}` : ""}
            </p>
          </div>
          <button
            onclick={() => { selected = new Set([b.id]); confirmingDelete = true; }}
            disabled={busy}
            class="shrink-0 p-1 text-gray-400 hover:text-red-600 dark:hover:text-red-400"
            title={t("browse.deleteOne")}
            aria-label={t("browse.deleteOne")}
          >
            <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      {/each}
      {#if matches.length > visibleCount}
        <button
          onclick={() => (visibleCount += PAGE_SIZE)}
          class="w-full py-2 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
        >
          {t("common.showMore", { count: matches.length - visibleCount })}
        </button>
      {/if}
    </div>
  {/if}
</div>
