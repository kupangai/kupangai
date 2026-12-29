<script lang="ts">
  // @ts-nocheck — svelte-check misidentifies $state/$derived runes as Svelte 4 stores
  import { sendMessage } from "~/lib/messaging";
  import ConfirmBar from "~/components/ui/ConfirmBar.svelte";
  import ProNotice from "~/components/ui/ProNotice.svelte";
  import ListToolbar from "~/components/ui/ListToolbar.svelte";
  import { matchesText, selectedAmong, toggleSelected } from "~/lib/selection";
  import { isPro as proActive } from "~/lib/license-state.svelte";
  import { t } from "~/lib/i18n/index.svelte";
  import EmptyState from "~/components/ui/EmptyState.svelte";
  import { notesOp, type NotesOperation } from "~/lib/storage/operation";

  interface BookmarkItem {
    id: string;
    title: string;
    url: string;
    note?: string;
  }

  type ViewState = "idle" | "loading" | "done";

  let viewState: ViewState = $state("idle");
  let bookmarks = $state<BookmarkItem[]>([]);
  let error = $state("");
  let editingId = $state<string | null>(null);
  let editText = $state("");
  let savingNote = $state(false);

  let genOp = $state<NotesOperation>({
    status: "idle",
    progress: null,
    generatedCount: 0,
    error: null,
    startedAt: null,
  });

  const unwatch = notesOp.watch((v) => {
    genOp = v;
    showRunningOperation();
    if (v.status === "done" && viewState === "done") {
      loadBookmarks();
    }
  });

  /** A generation already under way is shown right away, without "Load Bookmarks". */
  function showRunningOperation() {
    if (genOp.status === "running" && viewState === "idle") loadBookmarks();
  }

  async function loadGenStatus() {
    const res = await sendMessage({ type: "get-notes-status" });
    if (res.ok && "data" in res) genOp = res.data as NotesOperation;
    showRunningOperation();
  }

  async function loadBookmarks() {
    viewState = "loading";
    error = "";

    const treeRes = await sendMessage({ type: "get-bookmark-tree" });
    if (!treeRes.ok || !("data" in treeRes)) {
      error = "error" in treeRes ? (treeRes.error as string) : t("notes.loadFailed");
      viewState = "idle";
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
    viewState = "done";
  }

  let isPro = $derived(proActive());
  let confirmRegenerate = $state(false);

  async function generateNotes() {
    await sendMessage({ type: "run-generate-notes" });
  }

  async function regenerateNotes() {
    confirmRegenerate = false;
    await sendMessage({ type: "run-generate-notes", regenerate: true });
  }

  async function abortGenerate() {
    await sendMessage({ type: "abort-operation", operation: "notes" });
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

  const PAGE_SIZE = 50;
  let visibleCount = $state(PAGE_SIZE);
  let noteFilter = $state<"all" | "with" | "without">("all");
  let query = $state("");
  let selected = $state<Set<string>>(new Set());
  let matching = $derived(
    bookmarks.filter(
      (b) =>
        (noteFilter === "all" || !!b.note === (noteFilter === "with")) &&
        matchesText(query, b.title, b.url, b.note),
    ),
  );
  let visibleBookmarks = $derived(matching.slice(0, visibleCount));
  let ids = $derived(matching.map((b) => b.id));
  let selectedIds = $derived(selectedAmong(selected, ids));
  let selectedWithNotes = $derived(matching.filter((b) => b.note && selected.has(b.id)).map((b) => b.id));

  async function generateSelected() {
    const bookmarkIds = selectedIds;
    selected = new Set();
    await sendMessage({ type: "run-generate-notes", regenerate: true, bookmarkIds });
  }

  async function clearSelected() {
    const doomed = selectedWithNotes;
    // One at a time: each save rewrites the whole notes map
    for (const id of doomed) await sendMessage({ type: "set-note", bookmarkId: id, note: "" });
    bookmarks = bookmarks.map((b) => (doomed.includes(b.id) ? { ...b, note: undefined } : b));
    selected = new Set();
  }

  let withNotes = $derived(bookmarks.filter((b) => b.note));
  let withoutNotes = $derived(bookmarks.filter((b) => !b.note));
  let isGenerating = $derived(genOp.status === "running");

  $effect(() => {
    void query;
    visibleCount = PAGE_SIZE;
  });

  loadGenStatus();
</script>

<div class="fill-root space-y-4">
  {#if !isPro}
    <ProNotice message={t("pro.notice.notes")} />
  {/if}
  {#if viewState === "idle"}
    <EmptyState variant="notes" message={t("notes.intro")}>
      <button
      onclick={loadBookmarks}
      class="w-full px-4 py-2 text-sm font-medium rounded-md bg-indigo-600 text-white hover:bg-indigo-700"
    >
      {t("notes.load")}
    </button>
    </EmptyState>
  {:else if viewState === "loading"}
    <div class="flex flex-col items-center py-8 space-y-3">
      <div class="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
      <p class="text-sm text-gray-500 dark:text-gray-400">{t("notes.loading")}</p>
    </div>
  {:else}
    <div class="flex items-center justify-between">
      <p class="text-xs text-gray-500 dark:text-gray-400">
        {t("notes.counts", { with: withNotes.length, without: withoutNotes.length })}
      </p>
      {#if !isGenerating}
        <div class="flex gap-1">
          <button
            onclick={() => isPro && (confirmRegenerate = true)}
            disabled={bookmarks.length === 0 || confirmRegenerate}
            aria-disabled={!isPro}
            title={isPro ? t("notes.regenerateTitle") : t("pro.requiredTitle")}
            class="px-3 py-1.5 text-xs font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 disabled:opacity-50 {isPro ? 'hover:bg-gray-50 dark:hover:bg-gray-800' : 'opacity-50 cursor-not-allowed'}"
          >
            {t("notes.regenerate")}
          </button>
          <button
            onclick={() => isPro && generateNotes()}
            disabled={withoutNotes.length === 0}
            aria-disabled={!isPro}
            title={isPro ? undefined : t("pro.requiredTitle")}
            class="px-3 py-1.5 text-xs font-medium rounded-md bg-indigo-600 text-white disabled:opacity-50 {isPro ? 'hover:bg-indigo-700' : 'opacity-50 cursor-not-allowed'}"
          >
            {t("notes.generate", { count: withoutNotes.length })}
          </button>
        </div>
      {/if}
    </div>

    {#if confirmRegenerate && !isGenerating}
      <ConfirmBar
        message={t("notes.confirm.regenerate", { count: bookmarks.length })}
        confirmLabel={t("notes.regenerateLabel")}
        destructive={false}
        onconfirm={regenerateNotes}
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
          <p class="text-xs text-gray-500 dark:text-gray-400">{t("notes.generating")}</p>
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
        {t("notes.generated", { count: genOp.generatedCount })}
      </p>
    {/if}

    {#if bookmarks.length > 0}
      <div class="flex gap-1">
        {#each [
          { id: "all" as const, label: t("notes.filter.all"), count: bookmarks.length },
          { id: "with" as const, label: t("notes.filter.with"), count: withNotes.length },
          { id: "without" as const, label: t("notes.filter.without"), count: withoutNotes.length },
        ] as f (f.id)}
          <button
            class="px-2 py-1 text-xs rounded {noteFilter === f.id
              ? 'bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300'
              : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'}"
            aria-pressed={noteFilter === f.id}
            onclick={() => { noteFilter = f.id; visibleCount = PAGE_SIZE; }}
          >
            {f.label} ({f.count})
          </button>
        {/each}
      </div>
      <ListToolbar
        bind:query
        bind:selected
        {ids}
        disabled={isGenerating}
        actions={[
          {
            id: "generate",
            label: t("notes.generate", { count: selectedIds.length }),
            tone: "primary",
            disabled: !isPro,
            title: isPro ? undefined : t("pro.requiredTitle"),
            confirm: selectedWithNotes.length > 0
              ? t("notes.confirm.regenerateSelected", { count: selectedWithNotes.length })
              : undefined,
            confirmLabel: t("notes.regenerateLabel"),
            run: generateSelected,
          },
          {
            id: "clear",
            label: t("notes.clear"),
            tone: "danger",
            disabled: selectedWithNotes.length === 0,
            confirm: t("notes.confirm.clear", { count: selectedWithNotes.length }),
            run: clearSelected,
          },
        ]}
      />
    {/if}

    <div class="fill-list max-h-[340px] overflow-y-auto space-y-1">
      {#each visibleBookmarks as bookmark (bookmark.id)}
        <div class="p-2 rounded border border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800">
          {#if editingId === bookmark.id}
            <p class="text-sm font-medium text-gray-900 dark:text-gray-100 truncate mb-1">{bookmark.title}</p>
            <textarea
              bind:value={editText}
              rows="2"
              class="w-full text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-2 py-1 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 resize-none"
              placeholder={t("notes.placeholder")}
            ></textarea>
            <div class="flex gap-1 mt-1">
              <button
                onclick={saveEdit}
                disabled={savingNote}
                class="px-2 py-0.5 text-[10px] rounded bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {savingNote ? "..." : t("common.save")}
              </button>
              <button
                onclick={cancelEdit}
                class="px-2 py-0.5 text-[10px] rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
              >
                {t("common.cancel")}
              </button>
            </div>
          {:else}
            <div class="flex items-start justify-between gap-2">
              <input
                type="checkbox"
                class="mt-1"
                aria-label={t("list.selectOne", { title: bookmark.title || bookmark.url })}
                checked={selected.has(bookmark.id)}
                onchange={() => (selected = toggleSelected(selected, bookmark.id))}
              />
              <div class="min-w-0 flex-1">
                <p class="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">{bookmark.title}</p>
                <p class="text-xs text-gray-500 dark:text-gray-400 truncate">{bookmark.url}</p>
                {#if bookmark.note}
                  <p class="text-xs text-gray-600 dark:text-gray-300 mt-0.5">{bookmark.note}</p>
                {:else}
                  <p class="text-xs text-gray-300 dark:text-gray-600 mt-0.5 italic">{t("notes.none")}</p>
                {/if}
              </div>
              <button
                onclick={() => startEdit(bookmark)}
                class="shrink-0 px-2 py-1 text-[10px] rounded border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
              >
                {t("common.edit")}
              </button>
            </div>
          {/if}
        </div>
      {/each}
      {#if bookmarks.length === 0}
        <EmptyState variant="empty" title={t("notes.noBookmarks")} />
      {/if}
      {#if bookmarks.length > 0 && matching.length === 0}
        <EmptyState variant="empty" title={t("list.noMatch")} />
      {/if}
      {#if visibleCount < matching.length}
        <button
          onclick={() => (visibleCount += PAGE_SIZE)}
          class="w-full py-2 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-md"
        >
          {t("common.showMore", { count: matching.length - visibleCount })}
        </button>
      {/if}
    </div>

    {#if !isGenerating}
      <button
        onclick={() => {
          viewState = "idle";
          bookmarks = [];
        }}
        class="w-full px-3 py-2 text-sm font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
      >
        {t("common.back")}
      </button>
    {/if}
  {/if}
</div>
