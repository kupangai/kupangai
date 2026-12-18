<script lang="ts">
  import OrganizePreview from "~/components/OrganizePreview.svelte";
  import HealthDashboard from "~/components/HealthDashboard.svelte";
  import DuplicateList from "~/components/DuplicateList.svelte";
  import TagManager from "~/components/TagManager.svelte";
  import NotesManager from "~/components/NotesManager.svelte";
  import SearchOverlay from "~/components/SearchOverlay.svelte";
  import { sendMessage } from "~/lib/messaging";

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

  // Dashboard state
  let bookmarkCount = $state<number | null>(null);
  let folderCount = $state<number | null>(null);

  // Undo state
  let undoLoading = $state(false);
  let undoMessage = $state("");

  // Clean folders state
  let cleanLoading = $state(false);
  let cleanMessage = $state("");

  // Organize state
  type OrgState = "idle" | "loading" | "preview" | "applying" | "done";
  let orgState: OrgState = $state("idle");
  let orgError = $state("");
  let suggestions = $state<
    {
      bookmarkId: string;
      bookmarkTitle: string;
      bookmarkUrl: string;
      currentFolder: string;
      targetFolder: string;
      isNewFolder: boolean;
    }[]
  >([]);
  let orgResult = $state<{ moved: number; errors: string[] } | null>(null);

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
    orgState = "loading";
    orgError = "";
    suggestions = [];
    orgResult = null;

    const res = await sendMessage({ type: "organize-bookmarks", mode });

    if (!res.ok) {
      orgError = "error" in res ? (res.error as string) : "Organization failed";
      orgState = "idle";
      return;
    }

    const data = (res as { data: { suggestions: typeof suggestions } }).data;
    if (data.suggestions.length === 0) {
      orgError = "All bookmarks are already well-organized!";
      orgState = "idle";
      return;
    }

    suggestions = data.suggestions;
    orgState = "preview";
  }

  async function applySuggestions(
    selected: { bookmarkId: string; targetFolder: string }[],
  ) {
    orgState = "applying";
    const res = await sendMessage({
      type: "apply-suggestions",
      suggestions: selected,
    });

    if (res.ok && "data" in res) {
      orgResult = res.data as { moved: number; errors: string[] };
    }
    orgState = "done";
    loadDashboard();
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
    setTimeout(() => (undoMessage = ""), 3000);
  }

  async function cleanEmptyFolders() {
    cleanLoading = true;
    cleanMessage = "";
    const res = await sendMessage({ type: "clean-empty-folders" });
    if (res.ok && "data" in res) {
      const data = res.data as { removed: number };
      cleanMessage = data.removed > 0
        ? `Removed ${data.removed} empty folder${data.removed > 1 ? "s" : ""}`
        : "No empty folders found";
    } else {
      cleanMessage = "error" in res ? (res.error as string) : "Cleanup failed";
    }
    cleanLoading = false;
    loadDashboard();
    setTimeout(() => (cleanMessage = ""), 3000);
  }

  loadDashboard();
  loadLicenseStatus();
</script>

<div class="w-[420px] min-h-[520px] bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 flex flex-col">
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

    <main class="flex-1 p-4 overflow-y-auto">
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
            <button
              onclick={undoLast}
              disabled={undoLoading}
              class="flex-1 px-3 py-2 text-xs font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50"
            >
              {undoLoading ? "Undoing..." : "Undo Last Action"}
            </button>
            <button
              onclick={cleanEmptyFolders}
              disabled={cleanLoading}
              class="flex-1 px-3 py-2 text-xs font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50"
            >
              {cleanLoading ? "Cleaning..." : "Clean Empty Folders"}
            </button>
          </div>

          {#if undoMessage}
            <p class="text-xs text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30 p-2 rounded">{undoMessage}</p>
          {/if}
          {#if cleanMessage}
            <p class="text-xs text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-900/30 p-2 rounded">{cleanMessage}</p>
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
        <div class="space-y-4">
          {#if orgState === "idle"}
            <p class="text-sm text-gray-600 dark:text-gray-400">
              Use AI to organize your bookmarks into logical folders.
            </p>
            <div class="space-y-2">
              <button
                onclick={() => organize("uncategorized")}
                class="w-full px-4 py-2 text-sm font-medium rounded-md bg-indigo-600 text-white hover:bg-indigo-700"
              >
                Organize Uncategorized
              </button>
              <button
                onclick={() => isPro ? organize("all") : browser.runtime.openOptionsPage()}
                class="w-full px-4 py-2 text-sm font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 {!isPro ? 'opacity-75' : ''}"
              >
                Re-organize All Bookmarks
                {#if !isPro}<span class="ml-1 text-[10px] font-bold text-amber-500 dark:text-amber-400">PRO</span>{/if}
              </button>
            </div>
            {#if orgError}
              <p class="text-sm text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/30 p-3 rounded-md">
                {orgError}
              </p>
            {/if}
          {:else if orgState === "loading"}
            <div class="flex flex-col items-center py-8 space-y-3">
              <div
                class="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"
              ></div>
              <p class="text-sm text-gray-500 dark:text-gray-400">
                AI is analyzing your bookmarks...
              </p>
              <p class="text-xs text-gray-400 dark:text-gray-500">This may take a moment</p>
            </div>
          {:else if orgState === "preview"}
            <h2 class="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
              Suggested Moves
            </h2>
            <OrganizePreview
              {suggestions}
              onapply={applySuggestions}
              oncancel={() => {
                orgState = "idle";
              }}
            />
          {:else if orgState === "applying"}
            <div class="flex flex-col items-center py-8 space-y-3">
              <div
                class="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"
              ></div>
              <p class="text-sm text-gray-500 dark:text-gray-400">Moving bookmarks...</p>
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
                onclick={() => {
                  orgState = "idle";
                  orgResult = null;
                }}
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
