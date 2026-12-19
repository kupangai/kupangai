<script lang="ts">
  import { t } from "~/lib/i18n/index.svelte";
  import { sendMessage } from "~/lib/messaging";

  let { onclose }: { onclose: () => void } = $props();

  const PAGE_SIZE = 50;
  let query = $state("");
  let results = $state<{ id: string; title: string; url: string; parentId: string }[]>([]);
  let visibleCount = $state(PAGE_SIZE);
  let visibleResults = $derived(results.slice(0, visibleCount));
  let loading = $state(false);
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;

  function handleInput() {
    clearTimeout(debounceTimer);
    if (!query.trim()) {
      results = [];
      return;
    }
    debounceTimer = setTimeout(search, 200);
  }

  async function search() {
    if (!query.trim()) return;
    loading = true;
    const res = await sendMessage({ type: "search-bookmarks", query: query.trim() });
    if (res.ok && "data" in res) {
      results = (res.data as { bookmarks: typeof results }).bookmarks;
      visibleCount = PAGE_SIZE;
    }
    loading = false;
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") onclose();
  }

  function focus(node: HTMLElement) {
    node.focus();
  }
</script>

<div class="flex flex-col flex-1 min-h-0">
  <div class="p-3 border-b border-gray-200 dark:border-gray-700">
    <div class="relative">
      <input
        type="text"
        bind:value={query}
        oninput={handleInput}
        onkeydown={handleKeydown}
        placeholder={t("search.placeholder")}
        class="w-full pl-8 pr-8 py-2 text-sm rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
        use:focus
      />
      <svg class="absolute left-2.5 top-2.5 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
      </svg>
      <button
        onclick={onclose}
        class="absolute right-2 top-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
        title={t("search.close")}
      >
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  </div>

  <div class="flex-1 overflow-y-auto p-2">
    {#if loading}
      <div class="flex justify-center py-6">
        <div class="w-5 h-5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
      </div>
    {:else if results.length > 0}
      <div class="space-y-0.5">
        {#each visibleResults as result}
          <a
            href={result.url}
            target="_blank"
            rel="noopener noreferrer"
            class="block p-2 rounded hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors"
          >
            <p class="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">{result.title || result.url}</p>
            <p class="text-xs text-gray-400 dark:text-gray-500 truncate">{result.url}</p>
          </a>
        {/each}
        {#if visibleCount < results.length}
          <button
            onclick={() => (visibleCount += PAGE_SIZE)}
            class="w-full py-2 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-md"
          >
            {t("common.showMore", { count: results.length - visibleCount })}
          </button>
        {/if}
      </div>
    {:else if query.trim()}
      <p class="text-sm text-gray-400 dark:text-gray-500 text-center py-6">{t("search.none")}</p>
    {:else}
      <p class="text-sm text-gray-400 dark:text-gray-500 text-center py-6">{t("search.hint")}</p>
    {/if}
  </div>
</div>
