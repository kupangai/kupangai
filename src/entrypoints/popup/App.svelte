<script lang="ts">
  import OrganizePreview from "~/components/OrganizePreview.svelte";
  import HealthDashboard from "~/components/HealthDashboard.svelte";
  import DuplicateList from "~/components/DuplicateList.svelte";
  import TagManager from "~/components/TagManager.svelte";
  import NotesManager from "~/components/NotesManager.svelte";
  import SearchOverlay from "~/components/SearchOverlay.svelte";
  import { storage } from "wxt/utils/storage";
  import { settingsStorage } from "~/lib/storage/settings";
  import type { ProviderConfig } from "~/lib/ai/types";
  import BrowseView from "~/components/BrowseView.svelte";
  import type { BrowseFilter } from "~/lib/bookmarks/insights";
  import { uiStateStorage, insightsOpenStorage } from "~/lib/storage/ui-state";
  import ConfirmBar from "~/components/ui/ConfirmBar.svelte";
  import EmptyState from "~/components/ui/EmptyState.svelte";
  import ProBadge from "~/components/ui/ProBadge.svelte";
  import ProNotice from "~/components/ui/ProNotice.svelte";
  import { isPro as proActive } from "~/lib/license-state.svelte";
  import { requestAllSites } from "~/lib/permissions";
  import { sendMessage } from "~/lib/messaging";
  import { t } from "~/lib/i18n/index.svelte";
  import {
    organizeOp, healthOp, notesOp, tagsOp, duplicatesOp, cleanFoldersOp, mergeFoldersOp, autoOrganizeRetryQueue,
    type OrganizeOperation, type HealthOperation, type NotesOperation, type TagsOperation, type DuplicatesOperation, type CleanFoldersOperation, type MergeFoldersOperation,
  } from "~/lib/storage/operation";

  type Tab = "dashboard" | "organize" | "health" | "duplicates" | "notes" | "tags";
  let activeTab: Tab = $state("dashboard");

  // License
  let isPro = $derived(proActive());
  const premiumTabs: Tab[] = ["notes", "tags"];

  // Search
  let searchOpen = $state(false);

  // Global activity tracking
  let healthStatus = $state<HealthOperation["status"]>("idle");
  let statusesLoaded = $state(false);
  let deadLinks = $state<number | null>(null);
  let duplicateGroupCount = $state<number | null>(null);
  let softIssues = $state(0);
  let healthAt = $state<number | null>(null);
  let duplicatesAt = $state<number | null>(null);
  function applyHealth(op: HealthOperation) {
    const known = op.status === "done" || op.results.length > 0;
    deadLinks = known ? op.results.filter((r) => r.status === "broken" || r.status === "error").length : null;
    softIssues = known ? op.results.filter((r) => r.status === "redirect" || r.status === "timeout").length : 0;
    healthAt = op.completedAt ?? null;
  }
  function applyDuplicates(op: DuplicatesOperation) {
    duplicateGroupCount = op.status === "done" || op.groups.length > 0 ? op.groups.length : null;
    duplicatesAt = op.completedAt ?? null;
  }
  let notesStatus = $state<NotesOperation["status"]>("idle");
  let tagsStatus = $state<TagsOperation["status"]>("idle");
  let duplicatesStatus = $state<DuplicatesOperation["status"]>("idle");
  let cleanOp = $state<CleanFoldersOperation>({ status: "idle", progress: null, removedCount: 0, error: null });
  let mergeOp = $state<MergeFoldersOperation>({ status: "idle", progress: null, mergedCount: 0, error: null });
  let retryQueueCount = $state(0);
  let provider = $state<ProviderConfig | null | undefined>(undefined);
  let hasProvider = $derived(provider !== null);
  settingsStorage.get().then((c) => { provider = c; });
  storage.watch<ProviderConfig>("local:providerConfig", (c) => { provider = c; });
  const providerLabel = $derived.by(() => {
    if (!provider) return "";
    let host = provider.baseUrl;
    try { host = new URL(provider.baseUrl).host; } catch {}
    return `${host} · ${provider.model}`;
  });

  const unwatchHealth = healthOp.watch((op) => { healthStatus = op.status; applyHealth(op); });
  const unwatchNotes = notesOp.watch((op) => { notesStatus = op.status; });
  const unwatchTags = tagsOp.watch((op) => { tagsStatus = op.status; });
  const unwatchDuplicates = duplicatesOp.watch((op) => { duplicatesStatus = op.status; applyDuplicates(op); });
  const unwatchClean = cleanFoldersOp.watch((op) => { cleanOp = op; });
  const unwatchMerge = mergeFoldersOp.watch((op) => { mergeOp = op; });
  const unwatchRetry = autoOrganizeRetryQueue.watch((q) => { retryQueueCount = q.length; });

  async function loadAllStatuses() {
    const [h, n, t, d, cf, mf, rq] = await Promise.all([
      sendMessage({ type: "get-health-status" }),
      sendMessage({ type: "get-notes-status" }),
      sendMessage({ type: "get-tags-status" }),
      sendMessage({ type: "get-duplicates-status" }),
      sendMessage({ type: "get-clean-folders-status" }),
      sendMessage({ type: "get-merge-folders-status" }),
      sendMessage({ type: "get-auto-organize-retry-queue" }),
    ]);
    if (h.ok && "data" in h) { healthStatus = (h.data as HealthOperation).status; applyHealth(h.data as HealthOperation); }
    if (n.ok && "data" in n) notesStatus = (n.data as NotesOperation).status;
    if (t.ok && "data" in t) tagsStatus = (t.data as TagsOperation).status;
    if (d.ok && "data" in d) { duplicatesStatus = (d.data as DuplicatesOperation).status; applyDuplicates(d.data as DuplicatesOperation); }
    if (cf.ok && "data" in cf) cleanOp = cf.data as CleanFoldersOperation;
    if (mf.ok && "data" in mf) mergeOp = mf.data as MergeFoldersOperation;
    if (rq.ok && "data" in rq) retryQueueCount = (rq.data as { count: number }).count;
    statusesLoaded = true;
  }

  interface RunningOp { label: string; tab: Tab }
  let runningOps = $derived.by(() => {
    const ops: RunningOp[] = [];
    if (orgOp.status === "analyzing") ops.push({ label: t("activity.organizing"), tab: "organize" });
    if (orgOp.status === "applying") ops.push({ label: t("activity.moving"), tab: "organize" });
    if (healthStatus === "running") ops.push({ label: t("activity.health"), tab: "health" });
    if (healthStatus === "deleting") ops.push({ label: t("activity.healthDeleting"), tab: "health" });
    if (healthStatus === "replacing") ops.push({ label: t("activity.healthReplacing"), tab: "health" });
    if (notesStatus === "running") ops.push({ label: t("activity.notes"), tab: "notes" });
    if (tagsStatus === "running") ops.push({ label: t("activity.tags"), tab: "tags" });
    if (duplicatesStatus === "running") ops.push({ label: t("activity.scanning"), tab: "duplicates" });
    if (duplicatesStatus === "deleting") ops.push({ label: t("activity.duplicatesDeleting"), tab: "duplicates" });
    if (cleanOp.status === "running") ops.push({ label: t("activity.cleaning"), tab: "dashboard" });
    if (mergeOp.status === "running") ops.push({ label: t("activity.merging"), tab: "dashboard" });
    return ops;
  });

  // Dashboard state
  let bookmarkCount = $state<number | null>(null);
  let folderCount = $state<number | null>(null);

  // Organize state — driven by persistent storage, survives popup close/reopen
  let orgOp = $state<OrganizeOperation>({
    status: "idle",
    progress: null,
    applyProgress: null,
    suggestions: [],
    result: null,
    error: null,
    startedAt: null,
  });

  let orgState = $derived(orgOp.status === "analyzing" ? "loading" as const : orgOp.status);
  let orgError = $derived(orgOp.error ?? "");
  let suggestions = $derived(orgOp.suggestions);
  let orgResult = $derived(orgOp.result);
  let orgProgress = $derived(orgOp.progress);
  let applyProgress = $derived(orgOp.applyProgress);

  const unwatchOperation = organizeOp.watch((op) => {
    if (op.status === "done" && orgOp.status === "applying") loadDashboard();
    orgOp = op;
  });

  async function loadOrganizeStatus() {
    const res = await sendMessage({ type: "get-organize-status" });
    if (res.ok && "data" in res) {
      orgOp = res.data as OrganizeOperation;
    }
  }

  interface DashboardStats {
    bookmarks: number;
    folders: number;
    uncategorized: number;
    emptyFolders: number;
    duplicateFolders: number;
    topFolders: { path: string; count: number }[];
    largeFolders: number;
    topDomains: { domain: string; count: number }[];
    addedLast30d: number;
    olderThan2y: number;
    notesCount: number;
    tagsCount: number;
    autoLast7d: number;
  }
  const STALE_DAYS = 30;
  const daysSince = (ts: number | null) => (ts ? Math.floor((Date.now() - ts) / 86_400_000) : null);
  let stats = $state<DashboardStats | null>(null);
  let browse = $state<BrowseFilter | null>(null);

  // Restore where the user was (tab and Browse drill-down) and keep it saved
  const TABS: Tab[] = ["dashboard", "organize", "health", "duplicates", "notes", "tags"];
  const BROWSE_KINDS = ["older2y", "recent30", "auto7d", "folder", "domain"];
  let insightsOpen = $state(true);
  let insightsLoaded = $state(false);
  insightsOpenStorage.get().then((open) => {
    insightsOpen = open;
    insightsLoaded = true;
  });
  let uiRestored = $state(false);
  uiStateStorage.get().then((saved) => {
    if (saved) {
      if (TABS.includes(saved.tab as Tab)) activeTab = saved.tab as Tab;
      if (saved.browse && BROWSE_KINDS.includes(saved.browse.kind)) browse = saved.browse;
    }
    uiRestored = true;
  });
  $effect(() => {
    if (!uiRestored) return;
    uiStateStorage.set({ tab: activeTab, browse: $state.snapshot(browse) });
  });

  async function loadDashboard() {
    const res = await sendMessage({ type: "get-dashboard-stats" });
    if (res.ok && "data" in res) {
      stats = res.data as DashboardStats;
      bookmarkCount = stats.bookmarks;
      folderCount = stats.folders;
    }
  }

  // Refresh the counts whenever an operation that changes bookmarks finishes
  $effect(() => {
    void orgOp.status;
    void cleanOp.status;
    void mergeOp.status;
    loadDashboard();
  });

  // Keep the counts live when bookmarks change in the browser (debounced)
  $effect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(loadDashboard, 400);
    };
    const events = [
      browser.bookmarks.onCreated,
      browser.bookmarks.onRemoved,
      browser.bookmarks.onMoved,
      browser.bookmarks.onChanged,
      browser.bookmarks.onImportEnded,
    ];
    for (const e of events) e.addListener(refresh);
    return () => {
      clearTimeout(timer);
      for (const e of events) e.removeListener(refresh);
    };
  });

  async function startHealthCheck() {
    const access = requestAllSites();
    activeTab = "health";
    await access;
    await sendMessage({ type: "run-health-check" });
  }

  async function startDuplicateScan() {
    activeTab = "duplicates";
    await sendMessage({ type: "run-duplicates-scan" });
  }

  async function organize(mode: "all" | "uncategorized") {
    const res = await sendMessage({ type: "organize-bookmarks", mode });
    if (!res.ok) {
      orgOp = {
        ...orgOp,
        status: "error",
        error: "error" in res ? (res.error as string) : t("organize.failed"),
      };
    }
  }

  async function resetOrganize() {
    await sendMessage({ type: "reset-organize" });
  }

  async function applySuggestions(
    selected: { bookmarkId: string; targetFolder: string }[],
  ) {
    await sendMessage({ type: "run-apply-suggestions", suggestions: selected });
  }

  interface PendingConfirm {
    message: string;
    confirmLabel: string;
    destructive: boolean;
    action: () => void;
  }
  let pendingConfirm = $state<PendingConfirm | null>(null);

  async function cleanEmptyFolders() {
    pendingConfirm = {
      message: t("dashboard.confirm.clean"),
      confirmLabel: t("dashboard.confirm.cleanLabel"),
      destructive: true,
      action: () => { pendingConfirm = null; sendMessage({ type: "run-clean-folders" }); },
    };
  }

  async function resetCleanFolders() {
    await sendMessage({ type: "reset-clean-folders" });
    loadDashboard();
  }

  async function mergeDuplicateFolders() {
    pendingConfirm = {
      message: t("dashboard.confirm.merge"),
      confirmLabel: t("duplicates.merge"),
      destructive: false,
      action: () => { pendingConfirm = null; sendMessage({ type: "run-merge-folders" }); },
    };
  }

  async function resetMergeFolders() {
    await sendMessage({ type: "reset-merge-folders" });
    loadDashboard();
  }

  loadOrganizeStatus();
  loadAllStatuses();
</script>

{#snippet headerActions(cls: string)}
    <button
      onclick={() => (searchOpen = !searchOpen)}
      class="p-1 rounded transition-colors {cls}"
      title={t("header.search")}
    >
      <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
      </svg>
    </button>
    <button
      onclick={() => browser.runtime.openOptionsPage()}
      class="p-1 rounded transition-colors {cls}"
      title={t("header.settings")}
    >
      <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="2"
          d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.066 2.573c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.573 1.066c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.066-2.573c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
        />
        <path
          stroke-linecap="round"
          stroke-linejoin="round"
          stroke-width="2"
          d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
        />
      </svg>
    </button>
{/snippet}

<svelte:window
  onkeydown={(e) => {
    // Matches the "Search bookmarks (Ctrl+F)" tooltip; Cmd+F on macOS
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
      e.preventDefault();
      searchOpen = true;
    }
  }}
/>

<div class="app-root w-full min-h-full bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 flex flex-col">
  <header class="app-header bg-indigo-600 dark:bg-indigo-700 text-white px-4 py-3 flex items-center justify-between">
    <h1 class="app-title text-xl font-semibold">Kupangai</h1>
    <div class="flex items-center gap-1">
      {@render headerActions("hover:bg-indigo-500")}
    </div>
  </header>

  {#if runningOps.length > 0}
    <div class="bg-indigo-50 dark:bg-indigo-900/30 border-b border-indigo-200 dark:border-indigo-800 px-3 py-1.5 flex items-center gap-2">
      <div class="w-3 h-3 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin shrink-0"></div>
      <span class="text-[11px] text-indigo-700 dark:text-indigo-300 truncate">
        {runningOps.length === 1
          ? runningOps[0]!.label
          : t("activity.multiple", { count: runningOps.length })}
      </span>
      {#if runningOps.length === 1}
        <button
          onclick={() => (activeTab = runningOps[0]!.tab)}
          class="ml-auto text-[10px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline shrink-0"
        >{t("activity.view")}</button>
      {:else}
        <div class="ml-auto flex gap-1">
          {#each runningOps as op}
            <button
              onclick={() => (activeTab = op.tab)}
              class="text-[10px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              title={op.label}
            >{t(`tab.${op.tab}`)}</button>
          {/each}
        </div>
      {/if}
    </div>
  {/if}

  {#if searchOpen}
    <SearchOverlay onclose={() => (searchOpen = false)} />
  {:else}
    <nav class="flex border-b border-gray-200 dark:border-gray-700">
      {#each [
        { id: "dashboard" as Tab, label: t("tab.dashboard") },
        { id: "organize" as Tab, label: t("tab.organize") },
        { id: "health" as Tab, label: t("tab.health") },
        { id: "duplicates" as Tab, label: t("tab.duplicates") },
        { id: "notes" as Tab, label: t("tab.notes") },
        { id: "tags" as Tab, label: t("tab.tags") },
      ] as tab}
        <button
          class="flex-1 px-2 py-2 text-xs font-medium transition-colors {activeTab ===
          tab.id
            ? 'text-indigo-600 dark:text-indigo-400 border-b-2 border-indigo-600 dark:border-indigo-400'
            : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'}"
          onclick={() => (activeTab = tab.id)}
        >
          {tab.label}
          {#if !isPro && premiumTabs.includes(tab.id)}
            <ProBadge />
          {/if}
        </button>
      {/each}
      <div class="sidepanel-only items-center gap-0.5 px-1 text-gray-500 dark:text-gray-400">
        {@render headerActions("hover:bg-gray-100 dark:hover:bg-gray-800")}
      </div>
    </nav>

    <main class="flex-1 min-h-0 p-4 overflow-y-auto">
      {#if activeTab === "dashboard"}
        {#if browse}
          <BrowseView filter={browse} onback={() => (browse = null)} />
        {:else}
        <div class="space-y-4">
          <h2 class="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
            {t("dashboard.overview")}
          </h2>
          <div class="grid grid-cols-2 gap-3">
            <div class="bg-gray-50 dark:bg-gray-800 rounded-lg p-3">
              <p class="text-2xl font-bold text-gray-900 dark:text-gray-100">
                {bookmarkCount ?? "..."}
              </p>
              <p class="text-xs text-gray-500 dark:text-gray-400">{t("dashboard.bookmarks")}</p>
            </div>
            <div class="bg-gray-50 dark:bg-gray-800 rounded-lg p-3">
              <p class="text-2xl font-bold text-gray-900 dark:text-gray-100">
                {folderCount ?? "..."}
              </p>
              <p class="text-xs text-gray-500 dark:text-gray-400">{t("dashboard.folders")}</p>
            </div>
          </div>

          {#snippet attentionRow(label: string, action: string, onclick: () => void)}
            <button
              {onclick}
              class="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs rounded-md border border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800"
            >
              <span class="text-gray-700 dark:text-gray-300">{label}</span>
              <span class="shrink-0 font-medium text-indigo-600 dark:text-indigo-400">{action} &rarr;</span>
            </button>
          {/snippet}

          {#if stats}
            {@const canAct = cleanOp.status === "idle" && mergeOp.status === "idle" && !pendingConfirm}
            {@const needsHealthCheck = statusesLoaded && deadLinks === null && (healthStatus === "idle" || healthStatus === "error")}
            {@const needsDuplicateScan = statusesLoaded && duplicateGroupCount === null && (duplicatesStatus === "idle" || duplicatesStatus === "error")}
            {@const healthDays = daysSince(healthAt)}
            {@const duplicatesDays = daysSince(duplicatesAt)}
            {@const healthStale = !needsHealthCheck && healthDays !== null && healthDays >= STALE_DAYS}
            {@const duplicatesStale = !needsDuplicateScan && duplicatesDays !== null && duplicatesDays >= STALE_DAYS}
            {@const aiFailed = orgOp.status === "error" || notesStatus === "error" || tagsStatus === "error"}
            {@const hasItems =
              aiFailed || softIssues > 0 || healthStale || duplicatesStale ||
              needsHealthCheck || needsDuplicateScan ||
              stats.uncategorized > 0 || (deadLinks ?? 0) > 0 || (duplicateGroupCount ?? 0) > 0 ||
              (canAct && (stats.emptyFolders > 0 || stats.duplicateFolders > 0))}
            <h2 class="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
              {t("dashboard.attention")}
            </h2>
            {#if hasItems}
              <div class="space-y-2">
                {#if aiFailed}
                  {@render attentionRow(t("dashboard.attention.aiFailed"), t("header.settings"), () => browser.runtime.openOptionsPage())}
                {/if}
                {#if stats.uncategorized > 0}
                  {@render attentionRow(t("dashboard.attention.uncategorized", { count: stats.uncategorized }), t("dashboard.attention.organize"), () => (activeTab = "organize"))}
                {/if}
                {#if (deadLinks ?? 0) > 0}
                  {@render attentionRow(t("dashboard.attention.dead", { count: deadLinks ?? 0 }), t("dashboard.attention.review"), () => (activeTab = "health"))}
                {/if}
                {#if (duplicateGroupCount ?? 0) > 0}
                  {@render attentionRow(t("dashboard.attention.duplicates", { count: duplicateGroupCount ?? 0 }), t("dashboard.attention.review"), () => (activeTab = "duplicates"))}
                {/if}
                {#if softIssues > 0}
                  {@render attentionRow(t("dashboard.attention.softIssues", { count: softIssues }), t("dashboard.attention.review"), () => (activeTab = "health"))}
                {/if}
                {#if healthStale}
                  {@render attentionRow(t("dashboard.attention.healthStale", { count: healthDays ?? 0 }), t("dashboard.attention.runCheck"), startHealthCheck)}
                {/if}
                {#if duplicatesStale}
                  {@render attentionRow(t("dashboard.attention.duplicatesStale", { count: duplicatesDays ?? 0 }), t("dashboard.attention.scan"), startDuplicateScan)}
                {/if}
                {#if needsHealthCheck}
                  {@render attentionRow(t("dashboard.attention.neverChecked"), t("dashboard.attention.runCheck"), startHealthCheck)}
                {/if}
                {#if needsDuplicateScan}
                  {@render attentionRow(t("dashboard.attention.neverScanned"), t("dashboard.attention.scan"), startDuplicateScan)}
                {/if}
                {#if canAct && stats.emptyFolders > 0}
                  {@render attentionRow(t("dashboard.attention.emptyFolders", { count: stats.emptyFolders }), t("dashboard.attention.clean"), cleanEmptyFolders)}
                {/if}
                {#if canAct && stats.duplicateFolders > 0}
                  {@render attentionRow(t("dashboard.attention.duplicateFolders", { count: stats.duplicateFolders }), t("dashboard.attention.merge"), mergeDuplicateFolders)}
                {/if}
              </div>
            {:else if canAct && statusesLoaded}
              <EmptyState variant="success" title={t("dashboard.attention.none")} />
            {/if}
          {/if}

          {#if pendingConfirm}
            <ConfirmBar
              message={pendingConfirm.message}
              confirmLabel={pendingConfirm.confirmLabel}
              destructive={pendingConfirm.destructive}
              onconfirm={pendingConfirm.action}
              oncancel={() => (pendingConfirm = null)}
            />
          {/if}

          {#if cleanOp.status === "running"}
            <div class="bg-indigo-50 dark:bg-indigo-900/30 p-3 rounded-md space-y-2">
              <div class="flex items-center gap-2">
                <div class="w-3 h-3 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin shrink-0"></div>
                <span class="text-xs font-medium text-indigo-700 dark:text-indigo-300">{t("dashboard.cleaning")}</span>
              </div>
              {#if cleanOp.progress}
                <p class="text-[11px] text-gray-500 dark:text-gray-400">
                  {t("dashboard.cleaningProgress", { current: cleanOp.progress.current, total: cleanOp.progress.total, removed: cleanOp.removedCount })}
                </p>
                <div class="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-1.5">
                  <div
                    class="bg-indigo-600 h-1.5 rounded-full transition-all duration-300"
                    style="width: {cleanOp.progress.total > 0 ? (cleanOp.progress.current / cleanOp.progress.total) * 100 : 0}%"
                  ></div>
                </div>
              {/if}
              <button
                onclick={() => sendMessage({ type: "abort-operation", operation: "clean-folders" })}
                class="px-3 py-1 text-xs font-medium rounded-md border border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30"
              >
                {t("common.cancel")}
              </button>
            </div>
          {:else if cleanOp.status === "done"}
            <div class="bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 p-3 rounded-md flex items-center justify-between">
              <p class="text-xs font-medium text-green-800 dark:text-green-300">
                {cleanOp.removedCount > 0
                  ? t("dashboard.cleaned", { count: cleanOp.removedCount })
                  : t("dashboard.noEmpty")}
              </p>
              <button
                onclick={resetCleanFolders}
                class="text-[10px] font-medium text-green-600 dark:text-green-400 hover:underline shrink-0 ml-2"
              >{t("common.dismiss")}</button>
            </div>
          {:else if cleanOp.status === "error"}
            <div class="bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-3 rounded-md flex items-center justify-between">
              <p class="text-xs text-red-600 dark:text-red-400">{cleanOp.error ?? t("dashboard.cleanFailed")}</p>
              <button
                onclick={resetCleanFolders}
                class="text-[10px] font-medium text-red-600 dark:text-red-400 hover:underline shrink-0 ml-2"
              >{t("common.dismiss")}</button>
            </div>
          {/if}

          {#if mergeOp.status === "running"}
            <div class="bg-indigo-50 dark:bg-indigo-900/30 p-3 rounded-md space-y-2">
              <div class="flex items-center gap-2">
                <div class="w-3 h-3 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin shrink-0"></div>
                <span class="text-xs font-medium text-indigo-700 dark:text-indigo-300">{t("dashboard.merging")}</span>
              </div>
              {#if mergeOp.progress}
                <p class="text-[11px] text-gray-500 dark:text-gray-400">
                  {t("dashboard.mergingProgress", { current: mergeOp.progress.current, total: mergeOp.progress.total, merged: mergeOp.mergedCount })}
                </p>
                <div class="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-1.5">
                  <div
                    class="bg-indigo-600 h-1.5 rounded-full transition-all duration-300"
                    style="width: {mergeOp.progress.total > 0 ? (mergeOp.progress.current / mergeOp.progress.total) * 100 : 0}%"
                  ></div>
                </div>
              {/if}
              <button
                onclick={() => sendMessage({ type: "abort-operation", operation: "merge-folders" })}
                class="px-3 py-1 text-xs font-medium rounded-md border border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30"
              >
                {t("common.cancel")}
              </button>
            </div>
          {:else if mergeOp.status === "done"}
            <div class="bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 p-3 rounded-md flex items-center justify-between">
              <p class="text-xs font-medium text-green-800 dark:text-green-300">
                {mergeOp.mergedCount > 0
                  ? t("dashboard.merged", { count: mergeOp.mergedCount })
                  : t("dashboard.noDuplicateFolders")}
              </p>
              <button
                onclick={resetMergeFolders}
                class="text-[10px] font-medium text-green-600 dark:text-green-400 hover:underline shrink-0 ml-2"
              >{t("common.dismiss")}</button>
            </div>
          {:else if mergeOp.status === "error"}
            <div class="bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-3 rounded-md flex items-center justify-between">
              <p class="text-xs text-red-600 dark:text-red-400">{mergeOp.error ?? t("dashboard.mergeFailed")}</p>
              <button
                onclick={resetMergeFolders}
                class="text-[10px] font-medium text-red-600 dark:text-red-400 hover:underline shrink-0 ml-2"
              >{t("common.dismiss")}</button>
            </div>
          {/if}

          {#if retryQueueCount > 0}
            <div class="bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 p-3 rounded-md">
              <div class="flex items-center justify-between">
                <p class="text-xs text-amber-700 dark:text-amber-300">
                  {t("dashboard.pendingAuto", { count: retryQueueCount })}
                </p>
                <div class="flex gap-2 shrink-0 ml-2">
                  <button
                    onclick={() => sendMessage({ type: "retry-auto-organize-now" })}
                    class="text-[10px] font-medium text-amber-600 dark:text-amber-400 hover:underline"
                  >{t("dashboard.retryNow")}</button>
                  <button
                    onclick={() => sendMessage({ type: "clear-auto-organize-retry-queue" })}
                    class="text-[10px] font-medium text-amber-600 dark:text-amber-400 hover:underline"
                  >{t("dashboard.clear")}</button>
                </div>
              </div>
            </div>
          {/if}

          {#if !isPro}
            <ProNotice message={t("pro.notice.dashboard")} />
          {/if}

          {#if !hasProvider}
            <EmptyState variant="settings" message={t("dashboard.noProvider")}>
              <button
                onclick={() => browser.runtime.openOptionsPage()}
                class="w-full px-4 py-2 text-sm font-medium rounded-md bg-indigo-600 text-white hover:bg-indigo-700"
              >
                {t("dashboard.openSettings")}
              </button>
            </EmptyState>
          {/if}

          {#if stats && insightsLoaded}
            <details
              class="group rounded-md border border-gray-200 dark:border-gray-700"
              open={insightsOpen}
              ontoggle={(e) => {
                const open = e.currentTarget.open;
                if (open !== insightsOpen) {
                  insightsOpen = open;
                  insightsOpenStorage.set(open);
                }
              }}
            >
              <summary class="cursor-pointer select-none px-3 py-2 text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                {t("dashboard.insights")}
              </summary>
              <div class="px-3 pb-3 space-y-4 text-xs text-gray-700 dark:text-gray-300">
                {#snippet sectionTitle(label: string)}
                  <p class="mb-1 font-semibold text-gray-500 dark:text-gray-400">{label}</p>
                {/snippet}
                {#snippet coverageRow(label: string, done: number, tab: Tab, locked: boolean)}
                  <div>
                    <div class="flex items-center justify-between gap-2 mb-1">
                      <span>{label} {#if locked}<ProBadge />{/if}</span>
                      <span class="flex items-center gap-2">
                        <span class="tabular-nums">{done} / {stats?.bookmarks ?? 0}</span>
                        {#if done < (stats?.bookmarks ?? 0)}
                          <button class="font-medium text-indigo-600 dark:text-indigo-400 hover:underline" onclick={() => (activeTab = tab)}>
                            {t("dashboard.insights.generate")}
                          </button>
                        {/if}
                      </span>
                    </div>
                    <div class="h-1.5 rounded bg-gray-200 dark:bg-gray-700 overflow-hidden">
                      <div class="h-full bg-indigo-500" style="width: {stats && stats.bookmarks ? Math.min(100, (done / stats.bookmarks) * 100) : 0}%"></div>
                    </div>
                  </div>
                {/snippet}

                {#snippet drill(label: string, count: number, f: BrowseFilter)}
                  {#if count > 0}
                    <button class="block w-full text-left hover:underline" title={t("browse.open")} onclick={() => (browse = f)}>
                      {label} &rarr;
                    </button>
                  {:else}
                    <p>{label}</p>
                  {/if}
                {/snippet}

                {#if provider}
                  <div>
                    {@render sectionTitle(t("dashboard.insights.ai"))}
                    <p class="truncate" title={providerLabel}>{providerLabel}</p>
                  </div>
                {/if}

                <div class="space-y-2">
                  {@render sectionTitle(t("dashboard.insights.coverage"))}
                  {@render coverageRow(t("tab.notes"), stats.notesCount, "notes", !isPro)}
                  {@render coverageRow(t("tab.tags"), stats.tagsCount, "tags", !isPro)}
                </div>

                <div>
                  {@render sectionTitle(t("dashboard.insights.activity"))}
                  {@render drill(
                    stats.autoLast7d > 0
                      ? t("dashboard.insights.autoWeek", { count: stats.autoLast7d })
                      : t("dashboard.insights.noActivity"),
                    stats.autoLast7d,
                    { kind: "auto7d" },
                  )}
                </div>

                <div>
                  {@render sectionTitle(t("dashboard.insights.age"))}
                  {@render drill(t("dashboard.insights.added30", { count: stats.addedLast30d }), stats.addedLast30d, { kind: "recent30" })}
                  {@render drill(t("dashboard.insights.older2y", { count: stats.olderThan2y }), stats.olderThan2y, { kind: "older2y" })}
                </div>

                {#if stats.topFolders.length > 0}
                  <div>
                    {@render sectionTitle(t("dashboard.insights.largestFolders"))}
                    <ul class="space-y-0.5">
                      {#each stats.topFolders as f}
                        <li>
                          <button class="flex w-full justify-between gap-2 text-left hover:underline" title={t("browse.open")} onclick={() => (browse = { kind: "folder", path: f.path })}>
                            <span class="truncate">{f.path}</span>
                            <span class="tabular-nums text-gray-500 dark:text-gray-400">{f.count}</span>
                          </button>
                        </li>
                      {/each}
                    </ul>
                    {#if stats.largeFolders > 0}
                      <p class="mt-1 text-amber-600 dark:text-amber-400">{t("dashboard.insights.largeFolders", { count: stats.largeFolders })}</p>
                    {/if}
                  </div>
                {/if}

                {#if stats.topDomains.length > 0}
                  <div>
                    {@render sectionTitle(t("dashboard.insights.topDomains"))}
                    <ul class="space-y-0.5">
                      {#each stats.topDomains as d}
                        <li>
                          <button class="flex w-full justify-between gap-2 text-left hover:underline" title={t("browse.open")} onclick={() => (browse = { kind: "domain", domain: d.domain })}>
                            <span class="truncate">{d.domain}</span>
                            <span class="tabular-nums text-gray-500 dark:text-gray-400">{d.count}</span>
                          </button>
                        </li>
                      {/each}
                    </ul>
                  </div>
                {/if}
              </div>
            </details>
          {/if}
        </div>
        {/if}
      {:else if activeTab === "organize"}
        <div class="fill-root space-y-4">
          {#if orgState === "idle" || orgState === "error"}
            <EmptyState variant="organize" message={t("organize.intro")}>
              <div class="space-y-2">
              <button
                onclick={() => organize("uncategorized")}
                title={t("organize.uncategorizedTitle")}
                class="w-full px-4 py-2 text-sm font-medium rounded-md bg-indigo-600 text-white hover:bg-indigo-700"
              >
                {t("organize.uncategorized")}
              </button>
              <button
                onclick={() => isPro && organize("all")}
                aria-disabled={!isPro}
                title={isPro ? t("organize.reorganizeAllTitle") : t("pro.requiredTitle")}
                class="w-full px-4 py-2 text-sm font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 {isPro ? 'hover:bg-gray-50 dark:hover:bg-gray-800' : 'opacity-50 cursor-not-allowed'}"
              >
                {t("organize.reorganizeAll")}
                {#if !isPro}<ProBadge />{/if}
              </button>
            </div>
            </EmptyState>
            {#if orgError}
              <div class="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/30 p-3 rounded-md space-y-1">
                <p class="font-medium">{t("organize.failed")}</p>
                <p class="text-xs break-words">{orgError}</p>
              </div>
            {/if}
          {:else if orgState === "loading"}
            <div class="flex flex-col items-center py-6 space-y-4">
              <div
                class="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"
              ></div>
              <div class="text-center space-y-1">
                <p class="text-sm font-medium text-gray-700 dark:text-gray-300">
                  {t("organize.analyzing")}
                </p>
                {#if orgProgress}
                  <p class="text-xs text-gray-500 dark:text-gray-400">
                    {t("progress.batches", { batch: orgProgress.processedBatches, batches: orgProgress.totalBatches, done: orgProgress.processedItems, total: orgProgress.totalItems })}
                  </p>
                  <div class="w-48 mx-auto bg-gray-200 dark:bg-gray-700 rounded-full h-1.5 mt-2">
                    <div
                      class="bg-indigo-600 h-1.5 rounded-full transition-all duration-300"
                      style="width: {orgProgress.totalBatches > 0 ? (orgProgress.processedBatches / orgProgress.totalBatches) * 100 : 0}%"
                    ></div>
                  </div>
                {:else}
                  <p class="text-xs text-gray-500 dark:text-gray-400">{t("common.preparing")}</p>
                {/if}
                <button
                  onclick={() => sendMessage({ type: "abort-operation", operation: "organize" })}
                  class="mt-2 px-3 py-1 text-xs font-medium rounded-md border border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30"
                >
                  {t("common.cancel")}
                </button>
              </div>
            </div>
          {:else if orgState === "preview"}
            <h2 class="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
              {suggestions.length > 0 ? t("organize.suggestedMoves", { count: suggestions.length }) : t("organize.noChanges")}
            </h2>
            {#if suggestions.length > 0}
              <OrganizePreview
                {suggestions}
                onapply={applySuggestions}
                oncancel={resetOrganize}
              />
            {:else}
              <EmptyState variant="success" title={t("organize.allGood")}>
                <button
                onclick={resetOrganize}
                class="w-full mt-3 px-4 py-2 text-sm font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
              >
                {t("common.back")}
              </button>
              </EmptyState>
            {/if}
          {:else if orgState === "applying"}
            <div class="flex flex-col items-center py-6 space-y-4">
              <div
                class="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"
              ></div>
              <div class="text-center space-y-1">
                <p class="text-sm font-medium text-gray-700 dark:text-gray-300">
                  {t("organize.moving")}
                </p>
                {#if applyProgress}
                  <p class="text-xs text-gray-500 dark:text-gray-400">
                    {t("organize.movedProgress", { current: applyProgress.current, total: applyProgress.total })}
                  </p>
                  <div class="w-48 mx-auto bg-gray-200 dark:bg-gray-700 rounded-full h-1.5 mt-2">
                    <div
                      class="bg-indigo-600 h-1.5 rounded-full transition-all duration-300"
                      style="width: {applyProgress.total > 0 ? (applyProgress.current / applyProgress.total) * 100 : 0}%"
                    ></div>
                  </div>
                {/if}
                <button
                  onclick={() => sendMessage({ type: "abort-operation", operation: "apply" })}
                  class="mt-2 px-3 py-1 text-xs font-medium rounded-md border border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30"
                >
                  {t("common.cancel")}
                </button>
              </div>
            </div>
          {:else if orgState === "done"}
            <div class="space-y-3">
              {#if orgResult}
                <div class="bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 p-3 rounded-md">
                  <p class="text-sm font-medium text-green-800 dark:text-green-300">
                    {t("organize.moved", { count: orgResult.moved })}
                  </p>
                </div>
                {#if orgResult.errors.length > 0}
                  <div class="bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-3 rounded-md">
                    <p class="text-sm font-medium text-red-800 dark:text-red-300 mb-1">
                      {t("organize.errors", { count: orgResult.errors.length })}
                    </p>
                    {#each orgResult.errors as err}
                      <p class="text-xs text-red-600 dark:text-red-400">{err}</p>
                    {/each}
                  </div>
                {/if}
              {/if}
              <button
                onclick={resetOrganize}
                class="w-full px-4 py-2 text-sm font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
              >
                {t("common.back")}
              </button>
            </div>
          {/if}
        </div>
      {:else if activeTab === "health"}
        <HealthDashboard />
      {:else if activeTab === "duplicates"}
        <DuplicateList />
      {:else if activeTab === "notes"}
        <NotesManager />
      {:else if activeTab === "tags"}
        <TagManager />
      {/if}
    </main>
  {/if}
</div>
