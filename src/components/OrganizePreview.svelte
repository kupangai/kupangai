<script lang="ts">
  import { t } from "~/lib/i18n/index.svelte";
  import ListToolbar from "~/components/ui/ListToolbar.svelte";
  import EmptyState from "~/components/ui/EmptyState.svelte";
  import { matchesText } from "~/lib/selection";

  interface Suggestion {
    bookmarkId: string;
    bookmarkTitle: string;
    bookmarkUrl: string;
    currentFolder: string;
    targetFolder: string;
    isNewFolder: boolean;
    selected: boolean;
  }

  let {
    suggestions = [],
    onapply,
    oncancel,
  }: {
    suggestions: Omit<Suggestion, "selected">[];
    onapply: (selected: { bookmarkId: string; targetFolder: string }[]) => void;
    oncancel: () => void;
  } = $props();

  let items: Suggestion[] = $state([]);
  let query = $state("");

  $effect(() => {
    items = suggestions.map((s) => ({ ...s, selected: true }));
  });

  /** Only affects the moves matching the filter. */
  function setMatching(value: boolean) {
    const ids = new Set(matching.map((i) => i.bookmarkId));
    items = items.map((item) => (ids.has(item.bookmarkId) ? { ...item, selected: value } : item));
  }

  function apply() {
    const selected = items
      .filter((i) => i.selected)
      .map((i) => ({ bookmarkId: i.bookmarkId, targetFolder: i.targetFolder }));
    onapply(selected);
  }

  let selectedCount = $derived(items.filter((i) => i.selected).length);

  const PAGE_SIZE = 50;
  let visibleCount = $state(PAGE_SIZE);
  let matching = $derived(
    items.filter((i) => matchesText(query, i.bookmarkTitle, i.bookmarkUrl, i.currentFolder, i.targetFolder)),
  );
  let visibleItems = $derived(matching.slice(0, visibleCount));
</script>

<div class="fill-root space-y-3">
  <div class="flex items-center justify-between">
    <p class="text-sm text-gray-600 dark:text-gray-400">
      {t("organize.selectedToMove", { selected: selectedCount, total: items.length })}
    </p>
    <div class="flex gap-2 text-xs text-indigo-600 dark:text-indigo-400">
      <button onclick={() => setMatching(true)} class="hover:underline">{t("organize.selectAll")}</button>
      <button onclick={() => setMatching(false)} class="hover:underline">{t("list.unselectAll")}</button>
    </div>
  </div>

  <ListToolbar bind:query />

  <div class="fill-list max-h-[320px] overflow-y-auto space-y-1">
    {#if matching.length === 0}
      <EmptyState variant="empty" title={t("list.noMatch")} />
    {/if}
    {#each visibleItems as item (item.bookmarkId)}
      <label
        class="flex items-start gap-2 p-2 rounded hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer"
      >
        <input
          type="checkbox"
          checked={item.selected}
          onchange={() => (items = items.map((o) => (o.bookmarkId === item.bookmarkId ? { ...o, selected: !o.selected } : o)))}
          class="mt-0.5 rounded border-gray-300 dark:border-gray-600 text-indigo-600"
        />
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
            {item.bookmarkTitle}
          </p>
          <p class="text-xs text-gray-500 dark:text-gray-400 truncate">{item.bookmarkUrl}</p>
          <p class="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
            <span class="text-gray-500 dark:text-gray-400">{item.currentFolder}</span>
            <span class="mx-1">→</span>
            <span class="font-medium text-indigo-600 dark:text-indigo-400">
              {item.targetFolder}
            </span>
            {#if item.isNewFolder}
              <span class="ml-1 inline-block px-1 py-0.5 bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 rounded text-[10px]">
                {t("organize.newFolder")}
              </span>
            {/if}
          </p>
        </div>
      </label>
    {/each}
    {#if visibleCount < matching.length}
      <button
        onclick={() => (visibleCount += PAGE_SIZE)}
        class="w-full py-2 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-md"
      >
        {t("common.showMore", { count: matching.length - visibleCount })}
      </button>
    {/if}
  </div>

  <div class="flex gap-2 pt-2 border-t border-gray-200 dark:border-gray-700">
    <button
      onclick={apply}
      disabled={selectedCount === 0}
      class="flex-1 px-3 py-2 text-sm font-medium rounded-md bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
    >
      {t("organize.apply", { count: selectedCount })}
    </button>
    <button
      onclick={oncancel}
      class="px-3 py-2 text-sm font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
    >
      {t("common.cancel")}
    </button>
  </div>
</div>
