<script lang="ts">
  import OrganizePreview from "~/components/OrganizePreview.svelte";
  import HealthDashboard from "~/components/HealthDashboard.svelte";
  import DuplicateList from "~/components/DuplicateList.svelte";
  import TagManager from "~/components/TagManager.svelte";
  import NotesManager from "~/components/NotesManager.svelte";
  import SearchOverlay from "~/components/SearchOverlay.svelte";
  import ConfirmBar from "~/components/ui/ConfirmBar.svelte";
  import { sendMessage } from "~/lib/messaging";
  import {
    organizeOp, healthOp, notesOp, tagsOp, duplicatesOp, cleanFoldersOp, mergeFoldersOp, autoOrganizeRetryQueue,
    type OrganizeOperation, type HealthOperation, type NotesOperation, type TagsOperation, type DuplicatesOperation, type CleanFoldersOperation, type MergeFoldersOperation,
  } from "~/lib/storage/operation";

  type Tab = "dashboard" | "organize" | "health" | "duplicates" | "notes" | "tags";
  let activeTab: Tab = $state("dashboard");

  // License
  let isPro = $state(false);
  const premiumTabs: Tab[] = ["notes", "tags"];

  async function loadLicenseStatus() {
    const res = await sendMessage({ type: "get-license-status" });
    if (res.ok && "data" in res) {
      isPro = (res.data as { active: boolean }).active;
    }
  }

  // Search
  let searchOpen = $state(false);

  // Global activity tracking
  let healthStatus = $state<HealthOperation["status"]>("idle");
  let notesStatus = $state<NotesOperation["status"]>("idle");
  let tagsStatus = $state<TagsOperation["status"]>("idle");
  let duplicatesStatus = $state<DuplicatesOperation["status"]>("idle");
  let cleanOp = $state<CleanFoldersOperation>({ status: "idle", progress: null, removedCount: 0, error: null });
  let mergeOp = $state<MergeFoldersOperation>({ status: "idle", progress: null, mergedCount: 0, error: null });
  let retryQueueCount = $state(0);

  const unwatchHealth = healthOp.watch((op) => { healthStatus = op.status; });
  const unwatchNotes = notesOp.watch((op) => { notesStatus = op.status; });
  const unwatchTags = tagsOp.watch((op) => { tagsStatus = op.status; });
  const unwatchDuplicates = duplicatesOp.watch((op) => { duplicatesStatus = op.status; });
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
    if (h.ok && "data" in h) healthStatus = (h.data as HealthOperation).status;
    if (n.ok && "data" in n) notesStatus = (n.data as NotesOperation).status;
    if (t.ok && "data" in t) tagsStatus = (t.data as TagsOperation).status;
    if (d.ok && "data" in d) duplicatesStatus = (d.data as DuplicatesOperation).status;
    if (cf.ok && "data" in cf) cleanOp = cf.data as CleanFoldersOperation;
    if (mf.ok && "data" in mf) mergeOp = mf.data as MergeFoldersOperation;
    if (rq.ok && "data" in rq) retryQueueCount = (rq.data as { count: number }).count;
  }

  interface RunningOp { label: string; tab: Tab }
  let runningOps = $derived.by(() => {
    const ops: RunningOp[] = [];
    if (orgOp.status === "analyzing") ops.push({ label: "Organizing", tab: "organize" });
    if (orgOp.status === "applying") ops.push({ label: "Moving bookmarks", tab: "organize" });
    if (healthStatus === "running") ops.push({ label: "Health check", tab: "health" });
    if (healthStatus === "deleting") ops.push({ label: "Deleting unhealthy bookmarks", tab: "health" });
    if (healthStatus === "replacing") ops.push({ label: "Replacing with archives", tab: "health" });
    if (notesStatus === "running") ops.push({ label: "Generating notes", tab: "notes" });
    if (tagsStatus === "running") ops.push({ label: "Generating tags", tab: "tags" });
    if (duplicatesStatus === "running") ops.push({ label: "Scanning duplicates", tab: "duplicates" });
    if (duplicatesStatus === "deleting") ops.push({ label: "Deleting duplicates", tab: "duplicates" });
    if (cleanOp.status === "running") ops.push({ label: "Cleaning folders", tab: "dashboard" });
    if (mergeOp.status === "running") ops.push({ label: "Merging folders", tab: "dashboard" });
    return ops;
  });

  // Dashboard state
  let bookmarkCount = $state<number | null>(null);
  let folderCount = $state<number | null>(null);

  // Undo state
  let undoLoading = $state(false);
  let undoMessage = $state("");
  let lastAction = $state<{ description: string; timestamp: number } | null>(null);

  async function loadLastAction() {
    const res = await sendMessage({ type: "get-history" });
    if (res.ok && "data" in res) {
      const entries = (res.data as { entries: { description: string; timestamp: number }[] }).entries;
      lastAction = entries.length > 0 ? entries[0]! : null;
    }
  }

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

  async function loadDashboard() {
    const res = await sendMessage({ type: "get-bookmark-tree" });
    if (res.ok && "data" in res) {
      const data = res.data as {
        bookmarks: unknown[];
        folderPaths: string[];
      };
      bookmarkCount = data.bookmarks.length;
      folderCount = data.folderPaths.length;
    }
  }

  async function organize(mode: "all" | "uncategorized") {
    const res = await sendMessage({ type: "organize-bookmarks", mode });
    if (!res.ok) {
      orgOp = {
        ...orgOp,
        status: "error",
        error: "error" in res ? (res.error as string) : "Organization failed",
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

  async function undoLast() {
    undoLoading = true;
    undoMessage = "";
    const res = await sendMessage({ type: "undo" });
    if (res.ok) {
      undoMessage = "message" in res ? (res.message as string) : "Undone!";
    } else {
      undoMessage = "error" in res ? (res.error as string) : "Undo failed";
    }
    undoLoading = false;
    loadDashboard();
    loadLastAction();
    setTimeout(() => (undoMessage = ""), 3000);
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
      message: "Remove all empty bookmark folders? This cannot be undone.",
      confirmLabel: "Remove",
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
      message: "Merge duplicate folders? Bookmarks will be moved into the original. This cannot be undone.",
      confirmLabel: "Merge",
      destructive: false,
      action: () => { pendingConfirm = null; sendMessage({ type: "run-merge-folders" }); },
    };
  }

  async function resetMergeFolders() {
    await sendMessage({ type: "reset-merge-folders" });
    loadDashboard();
  }

  loadDashboard();
  loadLicenseStatus();
  loadOrganizeStatus();
  loadAllStatuses();
  loadLastAction();
</script>

<div class="app-root w-full min-h-full bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 flex flex-col">
  <header class="bg-indigo-600 dark:bg-indigo-700 text-white px-4 py-3 flex items-center justify-between">
    <h1 class="text-lg font-semibold">Kupangai</h1>
    <div class="flex items-center gap-1">
      <button
        onclick={() => (searchOpen = !searchOpen)}
        class="p-1 rounded hover:bg-indigo-500 transition-colors"
        title="Search bookmarks (Ctrl+F)"
      >
        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
      </button>
      <button
        onclick={() => browser.runtime.openOptionsPage()}
        class="p-1 rounded hover:bg-indigo-500 transition-colors"
        title="Settings"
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
    </div>
  </header>

  {#if runningOps.length > 0}
    <div class="bg-indigo-50 dark:bg-indigo-900/30 border-b border-indigo-200 dark:border-indigo-800 px-3 py-1.5 flex items-center gap-2">
      <div class="w-3 h-3 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin shrink-0"></div>
      <span class="text-[11px] text-indigo-700 dark:text-indigo-300 truncate">
        {runningOps.length === 1
          ? runningOps[0]!.label
          : `${runningOps.length} operations running`}
      </span>
      {#if runningOps.length === 1}
        <button
          onclick={() => (activeTab = runningOps[0]!.tab)}
          class="ml-auto text-[10px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline shrink-0"
        >View</button>
      {:else}
        <div class="ml-auto flex gap-1">
          {#each runningOps as op}
            <button
              onclick={() => (activeTab = op.tab)}
              class="text-[10px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              title={op.label}
            >{op.label.split(" ")[0]}</button>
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
        { id: "dashboard" as Tab, label: "Dashboard" },
        { id: "organize" as Tab, label: "Organize" },
        { id: "health" as Tab, label: "Health" },
        { id: "duplicates" as Tab, label: "Duplicates" },
        { id: "notes" as Tab, label: "Notes" },
        { id: "tags" as Tab, label: "Tags" },
      ] as tab}
        <button
          class="flex-1 px-2 py-2 text-[11px] font-medium transition-colors {activeTab ===
          tab.id
            ? 'text-indigo-600 dark:text-indigo-400 border-b-2 border-indigo-600 dark:border-indigo-400'
            : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-200'}"
          onclick={() => (activeTab = tab.id)}
        >
          {tab.label}
          {#if !isPro && premiumTabs.includes(tab.id)}
            <span class="ml-0.5 text-[9px] font-bold text-amber-500 dark:text-amber-400">PRO</span>
          {/if}
        </button>
      {/each}
    </nav>

    <main class="flex-1 min-h-0 p-4 overflow-y-auto">
      {#if activeTab === "dashboard"}
        <div class="space-y-4">
          <h2 class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
            Overview
          </h2>
          <div class="grid grid-cols-2 gap-3">
            <div class="bg-gray-50 dark:bg-gray-800 rounded-lg p-3">
              <p class="text-2xl font-bold text-gray-900 dark:text-gray-100">
                {bookmarkCount ?? "..."}
              </p>
              <p class="text-xs text-gray-500 dark:text-gray-400">Bookmarks</p>
            </div>
            <div class="bg-gray-50 dark:bg-gray-800 rounded-lg p-3">
              <p class="text-2xl font-bold text-gray-900 dark:text-gray-100">
                {folderCount ?? "..."}
              </p>
              <p class="text-xs text-gray-500 dark:text-gray-400">Folders</p>
            </div>
          </div>

          <div class="flex gap-2">
            {#if lastAction}
              <button
                onclick={undoLast}
                disabled={undoLoading}
                class="flex-1 min-w-0 px-3 py-2 text-xs font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50 text-left overflow-hidden"
                title={lastAction.description}
              >
                {#if undoLoading}
                  Undoing...
                {:else}
                  <span class="block">Undo</span>
                  <span class="block text-[10px] text-gray-400 dark:text-gray-500 truncate">{lastAction.description}</span>
                {/if}
              </button>
            {/if}
            {#if cleanOp.status === "idle" && !pendingConfirm}
              <button
                onclick={cleanEmptyFolders}
                class="flex-1 px-3 py-2 text-xs font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
                title="Remove all empty bookmark folders"
              >
                Clean Empty Folders
              </button>
            {/if}
          </div>
          {#if mergeOp.status === "idle" && !pendingConfirm}
            <button
              onclick={mergeDuplicateFolders}
              class="w-full px-3 py-2 text-xs font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
              title="Combine folders with the same name into one"
            >
              Merge Duplicate Folders
            </button>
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

          {#if undoMessage}
            <p class="text-xs text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30 p-2 rounded">{undoMessage}</p>
          {/if}

          {#if cleanOp.status === "running"}
            <div class="bg-indigo-50 dark:bg-indigo-900/30 p-3 rounded-md space-y-2">
              <div class="flex items-center gap-2">
                <div class="w-3 h-3 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin shrink-0"></div>
                <span class="text-xs font-medium text-indigo-700 dark:text-indigo-300">Cleaning empty folders...</span>
              </div>
              {#if cleanOp.progress}
                <p class="text-[11px] text-gray-500 dark:text-gray-400">
                  {cleanOp.progress.current} / {cleanOp.progress.total} checked &middot; {cleanOp.removedCount} removed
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
                Cancel
              </button>
            </div>
          {:else if cleanOp.status === "done"}
            <div class="bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 p-3 rounded-md flex items-center justify-between">
              <p class="text-xs font-medium text-green-800 dark:text-green-300">
                {cleanOp.removedCount > 0
                  ? `Removed ${cleanOp.removedCount} empty folder${cleanOp.removedCount > 1 ? "s" : ""}`
                  : "No empty folders found"}
              </p>
              <button
                onclick={resetCleanFolders}
                class="text-[10px] font-medium text-green-600 dark:text-green-400 hover:underline shrink-0 ml-2"
              >Dismiss</button>
            </div>
          {:else if cleanOp.status === "error"}
            <div class="bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-3 rounded-md flex items-center justify-between">
              <p class="text-xs text-red-600 dark:text-red-400">{cleanOp.error ?? "Cleanup failed"}</p>
              <button
                onclick={resetCleanFolders}
                class="text-[10px] font-medium text-red-600 dark:text-red-400 hover:underline shrink-0 ml-2"
              >Dismiss</button>
            </div>
          {/if}

          {#if mergeOp.status === "running"}
            <div class="bg-indigo-50 dark:bg-indigo-900/30 p-3 rounded-md space-y-2">
              <div class="flex items-center gap-2">
                <div class="w-3 h-3 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin shrink-0"></div>
                <span class="text-xs font-medium text-indigo-700 dark:text-indigo-300">Merging duplicate folders...</span>
              </div>
              {#if mergeOp.progress}
                <p class="text-[11px] text-gray-500 dark:text-gray-400">
                  {mergeOp.progress.current} / {mergeOp.progress.total} processed &middot; {mergeOp.mergedCount} merged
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
                Cancel
              </button>
            </div>
          {:else if mergeOp.status === "done"}
            <div class="bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 p-3 rounded-md flex items-center justify-between">
              <p class="text-xs font-medium text-green-800 dark:text-green-300">
                {mergeOp.mergedCount > 0
                  ? `Merged ${mergeOp.mergedCount} duplicate folder${mergeOp.mergedCount > 1 ? "s" : ""}`
                  : "No duplicate folders found"}
              </p>
              <button
                onclick={resetMergeFolders}
                class="text-[10px] font-medium text-green-600 dark:text-green-400 hover:underline shrink-0 ml-2"
              >Dismiss</button>
            </div>
          {:else if mergeOp.status === "error"}
            <div class="bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-3 rounded-md flex items-center justify-between">
              <p class="text-xs text-red-600 dark:text-red-400">{mergeOp.error ?? "Merge failed"}</p>
              <button
                onclick={resetMergeFolders}
                class="text-[10px] font-medium text-red-600 dark:text-red-400 hover:underline shrink-0 ml-2"
              >Dismiss</button>
            </div>
          {/if}

          {#if retryQueueCount > 0}
            <div class="bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-800 p-3 rounded-md">
              <div class="flex items-center justify-between">
                <p class="text-xs text-amber-700 dark:text-amber-300">
                  {retryQueueCount} bookmark{retryQueueCount > 1 ? "s" : ""} pending auto-organize
                </p>
                <div class="flex gap-2 shrink-0 ml-2">
                  <button
                    onclick={() => sendMessage({ type: "retry-auto-organize-now" })}
                    class="text-[10px] font-medium text-amber-600 dark:text-amber-400 hover:underline"
                  >Retry now</button>
                  <button
                    onclick={() => sendMessage({ type: "clear-auto-organize-retry-queue" })}
                    class="text-[10px] font-medium text-amber-600 dark:text-amber-400 hover:underline"
                  >Clear</button>
                </div>
              </div>
            </div>
          {/if}

          <p class="text-xs text-gray-400 dark:text-gray-500 mt-2">
            Configure your AI provider in
            <button
              class="text-indigo-600 dark:text-indigo-400 underline"
              onclick={() => browser.runtime.openOptionsPage()}
            >
              Settings
            </button>
            to get started.
          </p>
        </div>
      {:else if activeTab === "organize"}
        <div class="fill-root space-y-4">
          {#if orgState === "idle" || orgState === "error"}
            <p class="text-sm text-gray-600 dark:text-gray-400">
              Use AI to organize your bookmarks into logical folders.
            </p>
            <div class="space-y-2">
              <button
                onclick={() => organize("uncategorized")}
                title="Only moves bookmarks sitting loose in a top-level folder (e.g. Bookmarks Bar, Other Bookmarks). Bookmarks already in your own folders are left alone. You review every move before it is applied."
                class="w-full px-4 py-2 text-sm font-medium rounded-md bg-indigo-600 text-white hover:bg-indigo-700"
              >
                Organize Uncategorized
              </button>
              <button
                onclick={() => isPro ? organize("all") : browser.runtime.openOptionsPage()}
                title="Reconsiders every bookmark, including ones already in your own folders, and may propose moving them. You review every move before it is applied. Requires Pro."
                class="w-full px-4 py-2 text-sm font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 {!isPro ? 'opacity-75' : ''}"
              >
                Re-organize All Bookmarks
                {#if !isPro}<span class="ml-1 text-[10px] font-bold text-amber-500 dark:text-amber-400">PRO</span>{/if}
              </button>
            </div>
            {#if orgError}
              <div class="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/30 p-3 rounded-md space-y-1">
                <p class="font-medium">Organization failed</p>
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
                  AI is analyzing your bookmarks...
                </p>
                {#if orgProgress}
                  <p class="text-xs text-gray-500 dark:text-gray-400">
                    Batch {orgProgress.processedBatches} of {orgProgress.totalBatches}
                    &middot; {orgProgress.processedItems}/{orgProgress.totalItems} bookmarks
                  </p>
                  <div class="w-48 mx-auto bg-gray-200 dark:bg-gray-700 rounded-full h-1.5 mt-2">
                    <div
                      class="bg-indigo-600 h-1.5 rounded-full transition-all duration-300"
                      style="width: {orgProgress.totalBatches > 0 ? (orgProgress.processedBatches / orgProgress.totalBatches) * 100 : 0}%"
                    ></div>
                  </div>
                {:else}
                  <p class="text-xs text-gray-400 dark:text-gray-500">Preparing...</p>
                {/if}
                <button
                  onclick={() => sendMessage({ type: "abort-operation", operation: "organize" })}
                  class="mt-2 px-3 py-1 text-xs font-medium rounded-md border border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30"
                >
                  Cancel
                </button>
              </div>
            </div>
          {:else if orgState === "preview"}
            <h2 class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
              {suggestions.length > 0 ? `${suggestions.length} Suggested Moves` : 'No changes needed'}
            </h2>
            {#if suggestions.length > 0}
              <OrganizePreview
                {suggestions}
                onapply={applySuggestions}
                oncancel={resetOrganize}
              />
            {:else}
              <p class="text-sm text-gray-500 dark:text-gray-400 mt-2">All bookmarks are already well-organized!</p>
              <button
                onclick={resetOrganize}
                class="w-full mt-3 px-4 py-2 text-sm font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
              >
                Back
              </button>
            {/if}
          {:else if orgState === "applying"}
            <div class="flex flex-col items-center py-6 space-y-4">
              <div
                class="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"
              ></div>
              <div class="text-center space-y-1">
                <p class="text-sm font-medium text-gray-700 dark:text-gray-300">
                  Moving bookmarks...
                </p>
                {#if applyProgress}
                  <p class="text-xs text-gray-500 dark:text-gray-400">
                    {applyProgress.current} / {applyProgress.total} moved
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
                  Cancel
                </button>
              </div>
            </div>
          {:else if orgState === "done"}
            <div class="space-y-3">
              {#if orgResult}
                <div class="bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 p-3 rounded-md">
                  <p class="text-sm font-medium text-green-800 dark:text-green-300">
                    Moved {orgResult.moved} bookmarks successfully!
                  </p>
                </div>
                {#if orgResult.errors.length > 0}
                  <div class="bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 p-3 rounded-md">
                    <p class="text-sm font-medium text-red-800 dark:text-red-300 mb-1">
                      {orgResult.errors.length} errors:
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
                Back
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
