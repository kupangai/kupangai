<script lang="ts">
  import { tagStorage } from "~/lib/storage/tags";
  import { sendMessage } from "~/lib/messaging";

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
  let generating = $state(false);
  let genMessage = $state("");

  async function loadTags() {
    loading = true;
    allTags = await tagStorage.getAllTags();
    loading = false;
  }

  async function selectTag(tag: string) {
    selectedTag = tag;
    const bookmarkIds = await tagStorage.getBookmarksByTag(tag);
    const results: BookmarkWithTags[] = [];

    for (const id of bookmarkIds) {
      try {
        const [bm] = await browser.bookmarks.get(id);
        if (bm?.url) {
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
    await tagStorage.removeTag(bookmarkId, tag);
    bookmarksForTag = bookmarksForTag.filter((b) => b.id !== bookmarkId);
    allTags = await tagStorage.getAllTags();
  }

  async function generateTags() {
    generating = true;
    genMessage = "";

    const treeRes = await sendMessage({ type: "get-bookmark-tree" });
    if (!treeRes.ok || !("data" in treeRes)) {
      genMessage = "error" in treeRes ? (treeRes.error as string) : "Failed to load bookmarks";
      generating = false;
      return;
    }

    const data = treeRes.data as { bookmarks: { id: string }[] };
    const existingTagMap = await tagStorage.getAll();
    const untaggedIds = data.bookmarks
      .map((b) => b.id)
      .filter((id) => !existingTagMap[id] || existingTagMap[id].length === 0);

    if (untaggedIds.length === 0) {
      genMessage = "All bookmarks already have tags!";
      generating = false;
      setTimeout(() => (genMessage = ""), 3000);
      return;
    }

    const res = await sendMessage({ type: "generate-tags", bookmarkIds: untaggedIds });
    if (res.ok && "data" in res) {
      const tags = (res.data as { tags: Record<string, string[]> }).tags;
      const count = Object.keys(tags).length;
      genMessage = `Generated tags for ${count} bookmark${count !== 1 ? "s" : ""}`;
    } else {
      genMessage = "error" in res ? (res.error as string) : "Generation failed";
    }
    generating = false;
    await loadTags();
    setTimeout(() => (genMessage = ""), 3000);
  }

  loadTags();
</script>

<div class="space-y-4">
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
        &larr; All tags
      </button>
      <h3 class="text-sm font-medium text-gray-900 dark:text-gray-100">
        Tag: <span class="text-indigo-600 dark:text-indigo-400">{selectedTag}</span>
        <span class="text-gray-400 dark:text-gray-500 font-normal">
          ({bookmarksForTag.length})
        </span>
      </h3>
    </div>

    <div class="max-h-[350px] overflow-y-auto space-y-1">
      {#each bookmarksForTag as bookmark}
        <div class="flex items-start justify-between gap-2 p-2 rounded hover:bg-gray-50 dark:hover:bg-gray-800">
          <div class="min-w-0 flex-1">
            <p class="text-sm text-gray-900 dark:text-gray-100 truncate">{bookmark.title}</p>
            <p class="text-xs text-gray-400 dark:text-gray-500 truncate">{bookmark.url}</p>
          </div>
          <button
            onclick={() => removeTagFromBookmark(bookmark.id, selectedTag!)}
            class="shrink-0 text-[10px] text-red-500 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300"
          >
            Remove
          </button>
        </div>
      {/each}
      {#if bookmarksForTag.length === 0}
        <p class="text-sm text-gray-400 dark:text-gray-500 text-center py-4">
          No bookmarks with this tag.
        </p>
      {/if}
    </div>
  {:else}
    <div class="flex items-center justify-between">
      <p class="text-sm text-gray-600 dark:text-gray-400">
        Tags provide an additional way to organize bookmarks beyond folders.
      </p>
      <button
        onclick={generateTags}
        disabled={generating}
        class="shrink-0 px-3 py-1.5 text-xs font-medium rounded-md bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
      >
        {generating ? "Generating..." : "AI Generate"}
      </button>
    </div>

    {#if genMessage}
      <p class="text-xs text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30 p-2 rounded">{genMessage}</p>
    {/if}

    {#if generating}
      <div class="flex items-center gap-2 py-2">
        <div class="w-4 h-4 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
        <p class="text-xs text-gray-500 dark:text-gray-400">AI is generating tags... This may take a moment.</p>
      </div>
    {/if}

    {#if allTags.length > 0}
      <div class="flex flex-wrap gap-1.5">
        {#each allTags as tag}
          <button
            onclick={() => selectTag(tag)}
            class="px-2.5 py-1 text-xs rounded-full bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors"
          >
            {tag}
          </button>
        {/each}
      </div>
    {:else if !generating}
      <p class="text-sm text-gray-400 dark:text-gray-500 text-center py-4">
        No tags yet. Click "AI Generate" to automatically tag your bookmarks.
      </p>
    {/if}
  {/if}
</div>
