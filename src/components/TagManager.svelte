<script lang="ts">
  import { tagStorage } from "~/lib/storage/tags";
  import { getLiveBookmarkIds } from "~/lib/bookmarks/tree";
  import EmptyState from "~/components/ui/EmptyState.svelte";
  import { sendMessage } from "~/lib/messaging";
  import ConfirmBar from "~/components/ui/ConfirmBar.svelte";
  import ProNotice from "~/components/ui/ProNotice.svelte";
  import ListToolbar from "~/components/ui/ListToolbar.svelte";
  import { matchesText, selectedAmong, toggleSelected } from "~/lib/selection";
  import { isPro as proActive } from "~/lib/license-state.svelte";
  import { t } from "~/lib/i18n/index.svelte";
  import { tagsOp, type TagsOperation } from "~/lib/storage/operation";

  interface BookmarkWithTags {
    id: string;
    title: string;
    url: string;
    tags: string[];
  }

  let allTags = $state<string[]>([]);
  let selectedTag = $state<string | null>(null);
  let bookmarksForTag = $state<BookmarkWithTags[]>([]);
  let loading = $state(true);

  let genOp = $state<TagsOperation>({
    status: "idle",
    progress: null,
    generatedCount: 0,
    error: null,
    startedAt: null,
  });

  const unwatch = tagsOp.watch((v) => {
    genOp = v;
    if (v.status === "done") loadTags();
  });

  async function loadGenStatus() {
    const res = await sendMessage({ type: "get-tags-status" });
    if (res.ok && "data" in res) genOp = res.data as TagsOperation;
  }

  async function loadTags() {
    loading = true;
    allTags = await tagStorage.getAllTags();
    loading = false;
  }

  let pendingRemovalId = $state<string | null>(null);

  async function selectTag(tag: string) {
    selectedTag = tag;
    bookmarkQuery = "";
    selected = new Set();
    pendingRemovalId = null;
    visibleBookmarkCount = PAGE_SIZE;
    const bookmarkIds = await tagStorage.getBookmarksByTag(tag);
    const results: BookmarkWithTags[] = [];

    const liveIds = await getLiveBookmarkIds();

    for (const id of bookmarkIds) {
      try {
        const [bm] = await browser.bookmarks.get(id);
        if (bm?.url && liveIds.has(id)) {
          const tags = await tagStorage.getForBookmark(id);
          results.push({ id, title: bm.title ?? "", url: bm.url, tags });
        }
      } catch {
        await tagStorage.removeTag(id, tag);
      }
    }

    bookmarksForTag = results;
  }

  async function removeTagFromBookmark(bookmarkId: string, tag: string) {
    pendingRemovalId = null;
    await tagStorage.removeTag(bookmarkId, tag);
    bookmarksForTag = bookmarksForTag.filter((b) => b.id !== bookmarkId);
    allTags = await tagStorage.getAllTags();
  }

  async function removeTagFromSelected() {
    const doomed = selectedIds;
    const tag = selectedTag!;
    // One at a time: each removal rewrites the whole tag map
    for (const id of doomed) await tagStorage.removeTag(id, tag);
    bookmarksForTag = bookmarksForTag.filter((b) => !doomed.includes(b.id));
    selected = new Set();
    allTags = await tagStorage.getAllTags();
  }

  let isPro = $derived(proActive());
  let confirmRegenerate = $state(false);

  async function generateTags() {
    await sendMessage({ type: "run-generate-tags" });
  }

  async function regenerateTags() {
    confirmRegenerate = false;
    await sendMessage({ type: "run-generate-tags", regenerate: true });
  }

  async function abortGenerate() {
    await sendMessage({ type: "abort-operation", operation: "tags" });
  }

  let isGenerating = $derived(genOp.status === "running");

  const PAGE_SIZE = 50;
  let visibleTagCount = $state(PAGE_SIZE);
  let tagQuery = $state("");
  let matchingTags = $derived(allTags.filter((tag) => matchesText(tagQuery, tag)));
  let visibleTags = $derived(matchingTags.slice(0, visibleTagCount));
  let bookmarkQuery = $state("");
  let selected = $state<Set<string>>(new Set());
  let matchingBookmarks = $derived(bookmarksForTag.filter((b) => matchesText(bookmarkQuery, b.title, b.url)));
  let ids = $derived(matchingBookmarks.map((b) => b.id));
  let selectedIds = $derived(selectedAmong(selected, ids));
  let visibleBookmarkCount = $state(PAGE_SIZE);
  let visibleBookmarksForTag = $derived(matchingBookmarks.slice(0, visibleBookmarkCount));

  loadTags();
  loadGenStatus();
</script>

<div class="fill-root space-y-4">
  {#if loading}
    <div class="flex justify-center py-4">
      <div class="w-6 h-6 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
    </div>
  {:else if selectedTag}
    <div>
      <button
        onclick={() => {
          selectedTag = null;
          bookmarksForTag = [];
        }}
        class="text-xs text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 mb-2"
      >
        &larr; {t("tags.all")}
      </button>
      <h3 class="text-base font-medium text-gray-900 dark:text-gray-100">
        {t("tags.tagLabel")} <span class="text-indigo-600 dark:text-indigo-400">{selectedTag}</span>
        <span class="text-gray-500 dark:text-gray-400 font-normal">
          ({bookmarksForTag.length})
        </span>
      </h3>
    </div>

    <ListToolbar
      bind:query={bookmarkQuery}
      bind:selected
      {ids}
      actions={[{
        id: "remove-tag",
        label: t("tags.remove"),
        tone: "danger",
        confirm: t("tags.confirm.removeSelected", { tag: selectedTag, count: selectedIds.length }),
        run: removeTagFromSelected,
      }]}
    />

    <div class="fill-list max-h-[350px] overflow-y-auto space-y-1">
      {#each visibleBookmarksForTag as bookmark (bookmark.id)}
        <div class="flex items-start justify-between gap-2 p-2 rounded hover:bg-gray-50 dark:hover:bg-gray-800">
          <input
            type="checkbox"
            class="mt-1"
            aria-label={t("list.selectOne", { title: bookmark.title || bookmark.url })}
            checked={selected.has(bookmark.id)}
            onchange={() => (selected = toggleSelected(selected, bookmark.id))}
          />
          <div class="min-w-0 flex-1">
            <p class="text-sm text-gray-900 dark:text-gray-100 truncate">{bookmark.title}</p>
            <p class="text-xs text-gray-500 dark:text-gray-400 truncate">{bookmark.url}</p>
          </div>
          <button
            onclick={() => (pendingRemovalId = bookmark.id)}
            class="shrink-0 text-[10px] text-red-500 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300"
          >
            {t("tags.remove")}
          </button>
        </div>
        {#if pendingRemovalId === bookmark.id}
          <ConfirmBar
            message={t("tags.confirm.remove", { tag: selectedTag })}
            confirmLabel={t("tags.remove")}
            onconfirm={() => removeTagFromBookmark(bookmark.id, selectedTag!)}
            oncancel={() => (pendingRemovalId = null)}
          />
        {/if}
      {/each}
      {#if bookmarksForTag.length === 0}
        <EmptyState variant="empty" title={t("tags.noneForTag")} />
      {/if}
      {#if bookmarksForTag.length > 0 && matchingBookmarks.length === 0}
        <EmptyState variant="empty" title={t("list.noMatch")} />
      {/if}
      {#if visibleBookmarkCount < matchingBookmarks.length}
        <button
          onclick={() => (visibleBookmarkCount += PAGE_SIZE)}
          class="w-full py-2 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-md"
        >
          {t("common.showMore", { count: matchingBookmarks.length - visibleBookmarkCount })}
        </button>
      {/if}
    </div>
  {:else}
    {#if !isPro}
      <ProNotice message={t("pro.notice.tags")} />
    {/if}
    <div class="flex items-center justify-between">
      <p class="text-sm text-gray-600 dark:text-gray-400">
        {t("tags.intro")}
      </p>
      {#if !isGenerating}
        <div class="flex shrink-0 gap-1">
          <button
            onclick={() => isPro && (confirmRegenerate = true)}
            disabled={allTags.length === 0 || confirmRegenerate}
            aria-disabled={!isPro}
            title={isPro ? t("tags.regenerateTitle") : t("pro.requiredTitle")}
            class="px-3 py-1.5 text-xs font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 disabled:opacity-50 {isPro ? 'hover:bg-gray-50 dark:hover:bg-gray-800' : 'opacity-50 cursor-not-allowed'}"
          >
            {t("tags.regenerate")}
          </button>
          <button
            onclick={() => isPro && generateTags()}
            aria-disabled={!isPro}
            title={isPro ? undefined : t("pro.requiredTitle")}
            class="px-3 py-1.5 text-xs font-medium rounded-md bg-indigo-600 text-white {isPro ? 'hover:bg-indigo-700' : 'opacity-50 cursor-not-allowed'}"
          >
            {t("tags.generate")}
          </button>
        </div>
      {/if}
    </div>

    {#if confirmRegenerate && !isGenerating}
      <ConfirmBar
        message={t("tags.confirm.regenerate")}
        confirmLabel={t("tags.regenerateLabel")}
        destructive={false}
        onconfirm={regenerateTags}
        oncancel={() => (confirmRegenerate = false)}
      />
    {/if}

    {#if genOp.error}
      <div class="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/30 p-2 rounded space-y-1">
        <p class="font-medium">{t("generation.failed")}</p>
        <p class="break-words">{genOp.error}</p>
      </div>
    {/if}

    {#if isGenerating}
      <div class="flex flex-col items-center py-3 space-y-2">
        <div class="flex items-center gap-2">
          <div class="w-4 h-4 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
          <p class="text-xs text-gray-500 dark:text-gray-400">{t("tags.generating")}</p>
        </div>
        {#if genOp.progress}
          <p class="text-xs text-gray-500 dark:text-gray-400">
            {t("progress.batches", { batch: genOp.progress.processedBatches, batches: genOp.progress.totalBatches, done: genOp.progress.processedItems, total: genOp.progress.totalItems })}
          </p>
          <div class="w-40 bg-gray-200 dark:bg-gray-700 rounded-full h-1.5">
            <div
              class="bg-indigo-600 h-1.5 rounded-full transition-all duration-300"
              style="width: {genOp.progress.totalBatches > 0 ? (genOp.progress.processedBatches / genOp.progress.totalBatches) * 100 : 0}%"
            ></div>
          </div>
        {/if}
        <button
          onclick={abortGenerate}
          class="px-3 py-1 text-xs font-medium rounded-md border border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30"
        >
          {t("common.cancel")}
        </button>
      </div>
    {/if}

    {#if genOp.status === "done" && genOp.generatedCount > 0}
      <p class="text-xs text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-900/30 p-2 rounded">
        {t("tags.generated", { count: genOp.generatedCount })}
      </p>
    {/if}

    {#if allTags.length > 0}
      <ListToolbar bind:query={tagQuery} placeholder={t("tags.filter")} />
      {#if matchingTags.length === 0}
        <EmptyState variant="empty" title={t("list.noMatch")} />
      {/if}
      <div class="flex flex-wrap gap-1.5">
        {#each visibleTags as tag}
          <button
            onclick={() => selectTag(tag)}
            class="px-2.5 py-1 text-xs rounded-full bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors"
          >
            {tag}
          </button>
        {/each}
      </div>
      {#if visibleTagCount < matchingTags.length}
        <button
          onclick={() => (visibleTagCount += PAGE_SIZE)}
          class="w-full py-2 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-md"
        >
          {t("tags.showMore", { count: matchingTags.length - visibleTagCount })}
        </button>
      {/if}
    {:else if !isGenerating}
      <EmptyState variant="tags" message={t("tags.empty")} />
    {/if}
  {/if}
</div>
