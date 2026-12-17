<script lang="ts">
  import { sendMessage } from "~/lib/messaging";

  interface DuplicateBookmark {
    id: string;
    title: string;
    url: string;
    parentPath: string;
  }

  interface DuplicateGroup {
    normalizedUrl: string;
    type: "exact" | "near" | "title";
    bookmarks: DuplicateBookmark[];
  }

  type State = "idle" | "scanning" | "done";

  let state: State = $state("idle");
  let groups = $state<DuplicateGroup[]>([]);
  let error = $state("");

  let summary = $derived({
    exact: groups.filter((g) => g.type === "exact").length,
    near: groups.filter((g) => g.type === "near").length,
    title: groups.filter((g) => g.type === "title").length,
    total: groups.reduce((sum, g) => sum + g.bookmarks.length - 1, 0),
  });

  async function scan() {
    state = "scanning";
    error = "";
    groups = [];

    const res = await sendMessage({ type: "find-duplicates" });
    if (res.ok && "data" in res) {
      groups = (res.data as { groups: DuplicateGroup[] }).groups;
      state = "done";
    } else {
      error = "error" in res ? (res.error as string) : "Scan failed";
      state = "idle";
    }
  }

  async function deleteBookmark(
    groupIndex: number,
    bookmarkId: string,
  ) {
    const res = await sendMessage({
      type: "delete-bookmarks",
      ids: [bookmarkId],
    });
    if (res.ok) {
      groups = groups
        .map((g, i) => {
          if (i !== groupIndex) return g;
          return {
            ...g,
            bookmarks: g.bookmarks.filter((b) => b.id !== bookmarkId),
          };
        })
        .filter((g) => g.bookmarks.length > 1);
    }
  }

  async function keepOnlyFirst(groupIndex: number) {
    const group = groups[groupIndex];
    const toDelete = group.bookmarks.slice(1).map((b) => b.id);
    const res = await sendMessage({
      type: "delete-bookmarks",
      ids: toDelete,
    });
    if (res.ok) {
      groups = groups.filter((_, i) => i !== groupIndex);
    }
  }

  const typeLabels: Record<string, string> = {
    exact: "Exact",
    near: "Near",
    title: "Title match",
  };

  const typeColors: Record<string, string> = {
    exact: "bg-red-100 text-red-700",
    near: "bg-amber-100 text-amber-700",
    title: "bg-blue-100 text-blue-700",
  };
</script>

<div class="space-y-4">
  {#if state === "idle"}
    <p class="text-sm text-gray-600">
      Find duplicate bookmarks pointing to the same or similar URLs.
    </p>
    <button
      onclick={scan}
      class="w-full px-4 py-2 text-sm font-medium rounded-md bg-indigo-600 text-white hover:bg-indigo-700"
    >
      Scan for Duplicates
    </button>
    {#if error}
      <p class="text-sm text-red-600 bg-red-50 p-3 rounded-md">{error}</p>
    {/if}
  {:else if state === "scanning"}
    <div class="flex flex-col items-center py-8 space-y-3">
      <div
        class="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"
      ></div>
      <p class="text-sm text-gray-500">Scanning for duplicates...</p>
    </div>
  {:else}
    <div class="grid grid-cols-3 gap-2 text-center">
      <div class="bg-red-50 rounded p-2">
        <p class="text-lg font-bold text-red-700">{summary.exact}</p>
        <p class="text-[10px] text-red-600">Exact</p>
      </div>
      <div class="bg-amber-50 rounded p-2">
        <p class="text-lg font-bold text-amber-700">{summary.near}</p>
        <p class="text-[10px] text-amber-600">Near</p>
      </div>
      <div class="bg-blue-50 rounded p-2">
        <p class="text-lg font-bold text-blue-700">{summary.title}</p>
        <p class="text-[10px] text-blue-600">Title</p>
      </div>
    </div>

    {#if summary.total > 0}
      <p class="text-xs text-gray-500">
        {summary.total} duplicate bookmarks found across {groups.length} groups
      </p>
    {/if}

    <div class="max-h-[300px] overflow-y-auto space-y-3">
      {#each groups as group, gi}
        <div class="border border-gray-200 rounded-lg p-3">
          <div class="flex items-center justify-between mb-2">
            <span
              class="px-1.5 py-0.5 rounded text-[10px] font-medium {typeColors[
                group.type
              ]}"
            >
              {typeLabels[group.type]}
            </span>
            {#if group.type === "exact"}
              <button
                onclick={() => keepOnlyFirst(gi)}
                class="text-[10px] text-indigo-600 hover:text-indigo-800"
              >
                Keep first, delete rest
              </button>
            {/if}
          </div>
          {#each group.bookmarks as bookmark, bi}
            <div
              class="flex items-start justify-between gap-2 py-1 {bi > 0
                ? 'border-t border-gray-100'
                : ''}"
            >
              <div class="min-w-0 flex-1">
                <p class="text-sm text-gray-900 truncate">
                  {bookmark.title}
                </p>
                <p class="text-xs text-gray-400 truncate">{bookmark.url}</p>
                <p class="text-[10px] text-gray-400">{bookmark.parentPath}</p>
              </div>
              {#if bi > 0}
                <button
                  onclick={() => deleteBookmark(gi, bookmark.id)}
                  class="shrink-0 px-2 py-1 text-[10px] rounded border border-red-200 text-red-600 hover:bg-red-50"
                >
                  Delete
                </button>
              {/if}
            </div>
          {/each}
        </div>
      {/each}
      {#if groups.length === 0}
        <p class="text-sm text-gray-400 text-center py-4">
          No duplicates found!
        </p>
      {/if}
    </div>

    <button
      onclick={() => {
        state = "idle";
        groups = [];
      }}
      class="w-full px-3 py-2 text-sm font-medium rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50"
    >
      Back
    </button>
  {/if}
</div>
