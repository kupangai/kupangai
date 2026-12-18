<script lang="ts">
  // @ts-nocheck — svelte-check misidentifies $state/$derived runes as Svelte 4 stores
  import { sendMessage } from "~/lib/messaging";

  interface BookmarkItem {
    id: string;
    title: string;
    url: string;
    note?: string;
  }

  type State = "idle" | "loading" | "done";

  let state: State = $state("idle");
  let bookmarks = $state<BookmarkItem[]>([]);
  let generating = $state(false);
  let error = $state("");
  let editingId = $state<string | null>(null);
  let editText = $state("");
  let savingNote = $state(false);

  async function loadBookmarks() {
    state = "loading";
    error = "";

    const treeRes = await sendMessage({ type: "get-bookmark-tree" });
    if (!treeRes.ok || !("data" in treeRes)) {
      error = "error" in treeRes ? (treeRes.error as string) : "Failed to load bookmarks";
      state = "idle";
      return;
    }

    const data = treeRes.data as { bookmarks: { id: string; title: string; url: string }[] };
    const ids = data.bookmarks.map((b) => b.id);

    const notesRes = await sendMessage({ type: "get-notes", bookmarkIds: ids });
    const notes: Record<string, string> =
      notesRes.ok && "data" in notesRes
        ? (notesRes.data as { notes: Record<string, string> }).notes
        : {};

    bookmarks = data.bookmarks.map((b) => ({
      ...b,
      note: notes[b.id],
    }));
    state = "done";
  }

  async function generateNotes() {
    const withoutNotes = bookmarks.filter((b) => !b.note).map((b) => b.id);
    if (withoutNotes.length === 0) {
      error = "All bookmarks already have notes!";
      setTimeout(() => (error = ""), 3000);
      return;
    }

    generating = true;
    error = "";
    const res = await sendMessage({ type: "generate-notes", bookmarkIds: withoutNotes });
    if (res.ok && "data" in res) {
      const notes = (res.data as { notes: Record<string, string> }).notes;
      bookmarks = bookmarks.map((b) => ({
        ...b,
        note: notes[b.id] ?? b.note,
      }));
    } else {
      error = "error" in res ? (res.error as string) : "Generation failed";
    }
    generating = false;
  }

  function startEdit(bookmark: BookmarkItem) {
    editingId = bookmark.id;
    editText = bookmark.note ?? "";
  }

  async function saveEdit() {
    if (!editingId) return;
    savingNote = true;
    await sendMessage({ type: "set-note", bookmarkId: editingId, note: editText });
    bookmarks = bookmarks.map((b) =>
      b.id === editingId ? { ...b, note: editText || undefined } : b,
    );
    editingId = null;
    editText = "";
    savingNote = false;
  }

  function cancelEdit() {
    editingId = null;
    editText = "";
  }

  let withNotes = $derived(bookmarks.filter((b) => b.note));
  let withoutNotes = $derived(bookmarks.filter((b) => !b.note));
</script>

<div class="space-y-4">
  {#if state === "idle"}
    <p class="text-sm text-gray-600 dark:text-gray-400">
      AI-generated descriptions for your bookmarks. Useful for identifying cryptic or untitled bookmarks.
    </p>
    <button
      onclick={loadBookmarks}
      class="w-full px-4 py-2 text-sm font-medium rounded-md bg-indigo-600 text-white hover:bg-indigo-700"
    >
      Load Bookmarks
    </button>
  {:else if state === "loading"}
    <div class="flex flex-col items-center py-8 space-y-3">
      <div class="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
      <p class="text-sm text-gray-500 dark:text-gray-400">Loading bookmarks...</p>
    </div>
  {:else}
    <div class="flex items-center justify-between">
      <p class="text-xs text-gray-500 dark:text-gray-400">
        {withNotes.length} with notes, {withoutNotes.length} without
      </p>
      <button
        onclick={generateNotes}
        disabled={generating || withoutNotes.length === 0}
        class="px-3 py-1.5 text-xs font-medium rounded-md bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
      >
        {generating ? "Generating..." : `Generate (${withoutNotes.length})`}
      </button>
    </div>

    {#if error}
      <p class="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/30 p-2 rounded">{error}</p>
    {/if}

    {#if generating}
      <div class="flex items-center gap-2 py-2">
        <div class="w-4 h-4 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
        <p class="text-xs text-gray-500 dark:text-gray-400">AI is generating notes... This may take a moment.</p>
      </div>
    {/if}

    <div class="max-h-[340px] overflow-y-auto space-y-1">
      {#each bookmarks as bookmark}
        <div class="p-2 rounded border border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800">
          {#if editingId === bookmark.id}
            <p class="text-sm font-medium text-gray-900 dark:text-gray-100 truncate mb-1">{bookmark.title}</p>
            <textarea
              bind:value={editText}
              rows="2"
              class="w-full text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-2 py-1 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 resize-none"
              placeholder="Enter a note..."
            ></textarea>
            <div class="flex gap-1 mt-1">
              <button
                onclick={saveEdit}
                disabled={savingNote}
                class="px-2 py-0.5 text-[10px] rounded bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {savingNote ? "..." : "Save"}
              </button>
              <button
                onclick={cancelEdit}
                class="px-2 py-0.5 text-[10px] rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
              >
                Cancel
              </button>
            </div>
          {:else}
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0 flex-1">
                <p class="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">{bookmark.title}</p>
                <p class="text-xs text-gray-400 dark:text-gray-500 truncate">{bookmark.url}</p>
                {#if bookmark.note}
                  <p class="text-xs text-gray-600 dark:text-gray-300 mt-0.5">{bookmark.note}</p>
                {:else}
                  <p class="text-xs text-gray-300 dark:text-gray-600 mt-0.5 italic">No note</p>
                {/if}
              </div>
              <button
                onclick={() => startEdit(bookmark)}
                class="shrink-0 px-2 py-1 text-[10px] rounded border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
              >
                Edit
              </button>
            </div>
          {/if}
        </div>
      {/each}
      {#if bookmarks.length === 0}
        <p class="text-sm text-gray-400 dark:text-gray-500 text-center py-4">No bookmarks found.</p>
      {/if}
    </div>

    <button
      onclick={() => {
        state = "idle";
        bookmarks = [];
      }}
      class="w-full px-3 py-2 text-sm font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
    >
      Back
    </button>
  {/if}
</div>
