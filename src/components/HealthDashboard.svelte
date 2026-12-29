<script lang="ts">
  // @ts-nocheck — svelte-check misidentifies $state/$derived runes as Svelte 4 stores
  import { requestAllSites } from "~/lib/permissions";
  import { sendMessage } from "~/lib/messaging";
  import { t } from "~/lib/i18n/index.svelte";
  import EmptyState from "~/components/ui/EmptyState.svelte";
  import { healthOp, type HealthOperation, type HealthItem } from "~/lib/storage/operation";
  import ConfirmBar from "~/components/ui/ConfirmBar.svelte";
  import ListToolbar from "~/components/ui/ListToolbar.svelte";
  import { matchesText, selectedAmong, toggleSelected } from "~/lib/selection";
  import ProBadge from "~/components/ui/ProBadge.svelte";
  import { isPro as proActive } from "~/lib/license-state.svelte";

  interface PendingConfirm {
    message: string;
    confirmLabel: string;
    destructive: boolean;
    action: () => void;
  }
  let pendingConfirm = $state<PendingConfirm | null>(null);

  let op = $state<HealthOperation>({
    status: "idle",
    progress: null,
    deleteProgress: null,
    replaceProgress: null,
    results: [],
    error: null,
    startedAt: null,
  });

  type Filter = "all" | "broken" | "redirect" | "timeout" | "error" | "alive";
  let filter = $state<Filter>("all");
  let query = $state("");
  let selected = $state<Set<string>>(new Set());
  let exporting = $state(false);
  let isPro = $derived(proActive());

  const unwatch = healthOp.watch((v) => { op = v; });

  async function loadStatus() {
    const res = await sendMessage({ type: "get-health-status" });
    if (res.ok && "data" in res) op = res.data as HealthOperation;
  }

  let summary = $derived({
    total: op.results.length,
    alive: op.results.filter((r) => r.status === "alive").length,
    broken: op.results.filter((r) => r.status === "broken").length,
    redirect: op.results.filter((r) => r.status === "redirect").length,
    timeout: op.results.filter((r) => r.status === "timeout").length,
    error: op.results.filter((r) => r.status === "error").length,
  });

  let statusResults = $derived(
    filter === "all"
      ? op.results.filter((r) => r.status !== "alive")
      : op.results.filter((r) => r.status === filter),
  );
  let filteredResults = $derived(
    statusResults.filter((r) => matchesText(query, r.bookmarkTitle, r.bookmarkUrl, r.parentPath)),
  );
  let ids = $derived(filteredResults.map((r) => r.bookmarkId));
  let selectedIds = $derived(selectedAmong(selected, ids));
  let selectedArchivedIds = $derived(
    filteredResults.filter((r) => r.waybackUrl && selected.has(r.bookmarkId)).map((r) => r.bookmarkId),
  );
  // The "delete/replace everything" buttons would ignore a text filter or a selection
  let narrowed = $derived(query.trim() !== "" || selectedIds.length > 0);

  const PAGE_SIZE = 50;
  let visibleCount = $state(PAGE_SIZE);
  let visibleResults = $derived(filteredResults.slice(0, visibleCount));

  let archiveAvailableCount = $derived(
    op.results.filter((r) => r.waybackUrl).length,
  );

  async function deleteSelected() {
    const doomed = selectedIds;
    const res = await sendMessage({ type: "delete-bookmarks", ids: doomed });
    if (res.ok) {
      op = { ...op, results: op.results.filter((r) => !doomed.includes(r.bookmarkId)) };
      selected = new Set();
    }
  }

  async function moveSelected(target: { id: string; path: string }) {
    await sendMessage({ type: "move-bookmarks", ids: selectedIds, targetFolderId: target.id, targetFolderPath: target.path });
    selected = new Set();
  }

  async function replaceSelected() {
    const bookmarkIds = selectedArchivedIds;
    selected = new Set();
    await sendMessage({ type: "replace-all-with-archive", ids: bookmarkIds });
  }

  async function runCheck() {
    // The background reports a refusal, so the answer isn't needed here
    await requestAllSites();
    await sendMessage({ type: "run-health-check" });
  }

  async function abort() {
    await sendMessage({ type: "abort-operation", operation: "health" });
  }

  async function reset() {
    query = "";
    selected = new Set();
    await sendMessage({ type: "reset-health" });
  }

  function deleteBookmark(id: string) {
    pendingConfirm = {
      message: t("health.confirm.deleteOne"),
      confirmLabel: t("common.delete"),
      destructive: true,
      action: async () => {
        pendingConfirm = null;
        const res = await sendMessage({ type: "delete-bookmarks", ids: [id] });
        if (res.ok) {
          op = { ...op, results: op.results.filter((r) => r.bookmarkId !== id) };
        }
      },
    };
  }

  async function replaceWithArchive(bookmarkId: string, waybackUrl: string) {
    await sendMessage({ type: "replace-with-archive", bookmarkId, waybackUrl });
  }

  function replaceAllWithArchive() {
    if (archiveAvailableCount === 0) return;
    pendingConfirm = {
      message: t("health.confirm.replaceAll", { count: archiveAvailableCount }),
      confirmLabel: t("health.replace"),
      destructive: false,
      action: () => { pendingConfirm = null; sendMessage({ type: "replace-all-with-archive" }); },
    };
  }

  async function abortBulkReplace() {
    await sendMessage({ type: "abort-operation", operation: "health-replace" });
  }

  let isDeleting = $derived(op.status === "deleting");
  let isReplacing = $derived(op.status === "replacing");
  let isBusy = $derived(isDeleting || isReplacing);

  let deletableCount = $derived(
    op.results.filter((r) => r.status === "broken" || r.status === "error" || r.status === "timeout").length,
  );

  function deleteAllUnhealthy() {
    if (deletableCount === 0) return;
    pendingConfirm = {
      message: t("health.confirm.delete.all", { count: deletableCount }),
      confirmLabel: t("common.deleteAll"),
      destructive: true,
      action: () => { pendingConfirm = null; sendMessage({ type: "delete-all-unhealthy", statuses: ["broken", "error", "timeout"] }); },
    };
  }

  function deleteFiltered() {
    const count = filteredResults.length;
    if (count === 0) return;
    const statuses = filter === "all" ? ["broken", "error", "timeout"] : [filter];
    pendingConfirm = {
      message: t(`health.confirm.delete.${filter}`, { count }),
      confirmLabel: t("common.delete"),
      destructive: true,
      action: () => { pendingConfirm = null; sendMessage({ type: "delete-all-unhealthy", statuses }); },
    };
  }

  async function abortBulkDelete() {
    await sendMessage({ type: "abort-operation", operation: "health-delete" });
  }

  async function exportReport(format: "json" | "csv") {
    const access = requestAllSites();
    exporting = true;
    await access;
    const res = await sendMessage({ type: "export-health", format });
    if (res.ok && "data" in res) {
      const { content, filename } = res.data as { content: string; filename: string };
      const blob = new Blob([content], { type: format === "json" ? "application/json" : "text/csv" });
      const url = URL.createObjectURL(blob);
      await browser.downloads.download({ url, filename, saveAs: true });
      URL.revokeObjectURL(url);
    }
    exporting = false;
  }

  const statusColors: Record<string, string> = {
    alive: "text-green-600 bg-green-50 dark:text-green-400 dark:bg-green-900/30",
    broken: "text-red-600 bg-red-50 dark:text-red-400 dark:bg-red-900/30",
    redirect: "text-amber-600 bg-amber-50 dark:text-amber-400 dark:bg-amber-900/30",
    timeout: "text-orange-600 bg-orange-50 dark:text-orange-400 dark:bg-orange-900/30",
    error: "text-red-600 bg-red-50 dark:text-red-400 dark:bg-red-900/30",
  };

  $effect(() => {
    void query;
    visibleCount = PAGE_SIZE;
  });

  loadStatus();
</script>

<div class="fill-root space-y-4">
  {#if op.status === "idle" || op.status === "error"}
    <EmptyState variant="health" message={t("health.intro")}>
      <button
      onclick={runCheck}
      class="w-full px-4 py-2 text-sm font-medium rounded-md bg-indigo-600 text-white hover:bg-indigo-700"
      title={t("health.runTitle")}
    >
      {t("health.run")}
    </button>
    </EmptyState>
    {#if op.error}
      <div class="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/30 p-3 rounded-md space-y-1">
        <p class="font-medium">{t("health.failed")}</p>
        <p class="text-xs break-words">{op.error}</p>
      </div>
    {/if}
  {:else if op.status === "running"}
    <div class="flex flex-col items-center py-6 space-y-4">
      <div class="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
      <div class="text-center space-y-1">
        <p class="text-sm font-medium text-gray-700 dark:text-gray-300">{t("health.checking")}</p>
        {#if op.progress}
          <p class="text-xs text-gray-500 dark:text-gray-400">
            {t("health.checked", { current: op.progress.current, total: op.progress.total })}
          </p>
          <div class="w-48 mx-auto bg-gray-200 dark:bg-gray-700 rounded-full h-1.5 mt-2">
            <div
              class="bg-indigo-600 h-1.5 rounded-full transition-all duration-300"
              style="width: {op.progress.total > 0 ? (op.progress.current / op.progress.total) * 100 : 0}%"
            ></div>
          </div>
        {:else}
          <p class="text-xs text-gray-500 dark:text-gray-400">{t("common.preparing")}</p>
        {/if}
        <button
          onclick={abort}
          class="mt-2 px-3 py-1 text-xs font-medium rounded-md border border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30"
          title={t("health.stopTitle")}
        >
          {t("common.cancel")}
        </button>
      </div>
    </div>
  {:else}
    <div class="grid grid-cols-4 gap-2 text-center">
      <div class="bg-green-50 dark:bg-green-900/30 rounded p-2">
        <p class="text-lg font-bold text-green-700 dark:text-green-400">{summary.alive}</p>
        <p class="text-[10px] text-green-600 dark:text-green-500">{t("health.status.alive")}</p>
      </div>
      <div class="bg-red-50 dark:bg-red-900/30 rounded p-2">
        <p class="text-lg font-bold text-red-700 dark:text-red-400">{summary.broken}</p>
        <p class="text-[10px] text-red-600 dark:text-red-500">{t("health.status.broken")}</p>
      </div>
      <div class="bg-amber-50 dark:bg-amber-900/30 rounded p-2">
        <p class="text-lg font-bold text-amber-700 dark:text-amber-400">{summary.redirect}</p>
        <p class="text-[10px] text-amber-600 dark:text-amber-500">{t("health.status.redirect")}</p>
      </div>
      <div class="bg-orange-50 dark:bg-orange-900/30 rounded p-2">
        <p class="text-lg font-bold text-orange-700 dark:text-orange-400">
          {summary.timeout + summary.error}
        </p>
        <p class="text-[10px] text-orange-600 dark:text-orange-500">{t("health.summary.errors")}</p>
      </div>
    </div>

    <div class="flex items-center justify-between gap-2">
      <div class="flex flex-wrap gap-1">
        {#each [
          { id: "all" as const, label: t("health.filter.all"), count: summary.total - summary.alive },
          { id: "broken" as const, label: t("health.filter.broken"), count: summary.broken },
          { id: "redirect" as const, label: t("health.filter.redirect"), count: summary.redirect },
          { id: "timeout" as const, label: t("health.filter.timeout"), count: summary.timeout },
          { id: "error" as const, label: t("health.filter.error"), count: summary.error },
          { id: "alive" as const, label: t("health.filter.alive"), count: summary.alive },
        ] as f (f.id)}
          <button
            class="px-2 py-1 text-xs rounded {filter === f.id
              ? 'bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300'
              : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'}"
            aria-pressed={filter === f.id}
            onclick={() => { filter = f.id; visibleCount = PAGE_SIZE; pendingConfirm = null; }}
          >
            {f.label} ({f.count})
          </button>
        {/each}
      </div>
      <div class="flex gap-1">
        <button
          onclick={() => isPro && exportReport("csv")}
          disabled={exporting}
          aria-disabled={!isPro}
          title={isPro ? t("health.exportCsv") : t("pro.requiredTitle")}
          class="px-2 py-1 text-[10px] rounded border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-400 {isPro ? 'hover:bg-gray-100 dark:hover:bg-gray-800' : 'opacity-50 cursor-not-allowed'} disabled:opacity-50"
        >CSV{#if !isPro}<ProBadge />{/if}</button>
        <button
          onclick={() => isPro && exportReport("json")}
          disabled={exporting}
          aria-disabled={!isPro}
          title={isPro ? t("health.exportJson") : t("pro.requiredTitle")}
          class="px-2 py-1 text-[10px] rounded border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-400 {isPro ? 'hover:bg-gray-100 dark:hover:bg-gray-800' : 'opacity-50 cursor-not-allowed'} disabled:opacity-50"
        >JSON{#if !isPro}<ProBadge />{/if}</button>
      </div>
    </div>

    {#if isDeleting && op.deleteProgress}
      <div class="space-y-2">
        <p class="text-xs text-gray-500 dark:text-gray-400">
          {t("health.deleting", { current: op.deleteProgress.current, total: op.deleteProgress.total })}
        </p>
        <div class="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-1.5">
          <div
            class="bg-red-500 h-1.5 rounded-full transition-all duration-300"
            style="width: {op.deleteProgress.total > 0 ? (op.deleteProgress.current / op.deleteProgress.total) * 100 : 0}%"
          ></div>
        </div>
        <button
          onclick={abortBulkDelete}
          class="w-full px-3 py-2 text-sm font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
          title={t("health.stopDeleteTitle")}
        >
          {t("common.stop")}
        </button>
      </div>
    {:else if isReplacing && op.replaceProgress}
      <div class="space-y-2">
        <p class="text-xs text-gray-500 dark:text-gray-400">
          {t("health.replacing", { current: op.replaceProgress.current, total: op.replaceProgress.total })}
        </p>
        <div class="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-1.5">
          <div
            class="bg-indigo-500 h-1.5 rounded-full transition-all duration-300"
            style="width: {op.replaceProgress.total > 0 ? (op.replaceProgress.current / op.replaceProgress.total) * 100 : 0}%"
          ></div>
        </div>
        <button
          onclick={abortBulkReplace}
          class="w-full px-3 py-2 text-sm font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
          title={t("health.stopReplaceTitle")}
        >
          {t("common.stop")}
        </button>
      </div>
    {:else if pendingConfirm}
      <ConfirmBar
        message={pendingConfirm.message}
        confirmLabel={pendingConfirm.confirmLabel}
        destructive={pendingConfirm.destructive}
        onconfirm={pendingConfirm.action}
        oncancel={() => (pendingConfirm = null)}
      />
    {:else if !narrowed}
      <div class="flex gap-2">
        {#if deletableCount > 0 && filter !== "alive" && statusResults.length > 0}
          <button
            onclick={filter === "all" ? deleteAllUnhealthy : deleteFiltered}
            class="flex-1 px-3 py-2 text-xs font-medium rounded-md border border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30"
            title={t("health.deleteBtnTitle")}
          >
            {t(`health.deleteBtn.${filter}`, { count: filteredResults.length })}
          </button>
        {/if}
        {#if archiveAvailableCount > 0}
          <button
            onclick={replaceAllWithArchive}
            class="flex-1 px-3 py-2 text-xs font-medium rounded-md border border-indigo-300 dark:border-indigo-700 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30"
            title={t("health.replaceAllTitle")}
          >
            {t("health.replaceAll", { count: archiveAvailableCount })}
          </button>
        {/if}
      </div>
    {/if}

    <ListToolbar
      bind:query
      bind:selected
      {ids}
      disabled={isBusy}
      onmove={moveSelected}
      actions={[
        {
          id: "delete",
          label: t("common.delete"),
          tone: "danger",
          confirm: t("list.confirmDelete", { count: selectedIds.length }),
          run: deleteSelected,
        },
        ...(selectedArchivedIds.length > 0
          ? [{
              id: "replace",
              label: t("health.replaceAll", { count: selectedArchivedIds.length }),
              confirm: t("health.confirm.replaceAll", { count: selectedArchivedIds.length }),
              confirmLabel: t("health.replace"),
              run: replaceSelected,
            }]
          : []),
      ]}
    />

    <div class="fill-list max-h-[280px] overflow-y-auto space-y-1">
      {#each visibleResults as item (item.bookmarkId)}
        <div class="p-2 rounded border border-gray-100 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800">
          <div class="flex items-start justify-between gap-2">
            <input
              type="checkbox"
              class="mt-1"
              aria-label={t("list.selectOne", { title: item.bookmarkTitle || item.bookmarkUrl })}
              checked={selected.has(item.bookmarkId)}
              onchange={() => (selected = toggleSelected(selected, item.bookmarkId))}
            />
            <div class="min-w-0 flex-1">
              <p class="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                {item.bookmarkTitle}
              </p>
              <p class="text-xs text-gray-500 dark:text-gray-400 truncate">{item.bookmarkUrl}</p>
              <span
                class="inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] font-medium {statusColors[item.status]}"
              >
                {t(`health.status.${item.status}`).toUpperCase()}
                {item.httpStatus ? ` (${item.httpStatus})` : ""}
              </span>
            </div>
            {#if !isBusy}
              <div class="flex gap-1 shrink-0">
                {#if item.waybackUrl}
                  <button
                    onclick={() => replaceWithArchive(item.bookmarkId, item.waybackUrl)}
                    class="px-2 py-1 text-[10px] rounded border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30"
                    title={t("health.replaceTitle")}
                  >
                    {t("health.replace")}
                  </button>
                {/if}
                <button
                  onclick={() => deleteBookmark(item.bookmarkId)}
                  class="px-2 py-1 text-[10px] rounded border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30"
                  title={t("health.deleteTitle")}
                >
                  {t("common.delete")}
                </button>
              </div>
            {/if}
          </div>
          {#if item.waybackUrl}
            <div class="mt-1 text-xs">
              <a
                href={item.waybackUrl}
                target="_blank"
                rel="noopener noreferrer"
                class="text-indigo-600 dark:text-indigo-400 underline"
                title={t("health.archivedTitle")}
              >
                {t("health.archived")}
              </a>
            </div>
          {:else if item.waybackUrl === null && (item.status === "broken" || item.status === "error")}
            <div class="mt-1 text-xs">
              <span class="text-gray-500 dark:text-gray-400">{t("health.noArchive")}</span>
            </div>
          {/if}
        </div>
      {/each}
      {#if filteredResults.length === 0}
        {#if query || filter === "alive"}
          <EmptyState variant="empty" title={t("list.noMatch")} />
        {:else}
          <EmptyState variant="success" title={t("health.noIssues")} />
        {/if}
      {/if}
      {#if visibleCount < filteredResults.length}
        <button
          onclick={() => (visibleCount += PAGE_SIZE)}
          class="w-full py-2 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 rounded-md"
        >
          {t("common.showMore", { count: filteredResults.length - visibleCount })}
        </button>
      {/if}
    </div>

    <button
      onclick={reset}
      disabled={isBusy}
      class="w-full px-3 py-2 text-sm font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50"
      title={t("health.backTitle")}
    >
      {t("common.back")}
    </button>
  {/if}
</div>
