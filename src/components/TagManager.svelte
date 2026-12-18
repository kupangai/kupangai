<script lang="ts">
  import { tagStorage } from "~/lib/storage/tags";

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
    <p class="text-sm text-gray-600 dark:text-gray-400">
      Tags provide an additional way to organize bookmarks beyond folders.
    </p>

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
    {:else}
      <p class="text-sm text-gray-400 dark:text-gray-500 text-center py-4">
        No tags yet. Tags will be suggested by AI during organization, or you can add them manually from the bookmark manager.
      </p>
    {/if}
  {/if}
</div>
