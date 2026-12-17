<script lang="ts">
  import OrganizePreview from "~/components/OrganizePreview.svelte";
  import HealthDashboard from "~/components/HealthDashboard.svelte";
  import DuplicateList from "~/components/DuplicateList.svelte";
  import TagManager from "~/components/TagManager.svelte";
  import { sendMessage } from "~/lib/messaging";

  type Tab = "dashboard" | "organize" | "health" | "duplicates" | "tags";
  let activeTab: Tab = $state("dashboard");

  // Dashboard state
  let bookmarkCount = $state<number | null>(null);
  let folderCount = $state<number | null>(null);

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

  loadDashboard();
</script>

<div class="w-[420px] min-h-[520px] bg-white text-gray-900 flex flex-col">
  <header class="bg-indigo-600 text-white px-4 py-3 flex items-center justify-between">
    <h1 class="text-lg font-semibold">Bookmarks AI Organizer</h1>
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
  </header>

  <nav class="flex border-b border-gray-200">
    {#each [
      { id: "dashboard" as Tab, label: "Dashboard" },
      { id: "organize" as Tab, label: "Organize" },
      { id: "health" as Tab, label: "Health" },
      { id: "duplicates" as Tab, label: "Duplicates" },
      { id: "tags" as Tab, label: "Tags" },
    ] as tab}
      <button
        class="flex-1 px-3 py-2 text-xs font-medium transition-colors {activeTab ===
        tab.id
          ? 'text-indigo-600 border-b-2 border-indigo-600'
          : 'text-gray-500 hover:text-gray-700'}"
        onclick={() => (activeTab = tab.id)}
      >
        {tab.label}
      </button>
    {/each}
  </nav>

  <main class="flex-1 p-4 overflow-y-auto">
    {#if activeTab === "dashboard"}
      <div class="space-y-4">
        <h2
          class="text-xs font-semibold text-gray-500 uppercase tracking-wide"
        >
          Overview
        </h2>
        <div class="grid grid-cols-2 gap-3">
          <div class="bg-gray-50 rounded-lg p-3">
            <p class="text-2xl font-bold text-gray-900">
              {bookmarkCount ?? "..."}
            </p>
            <p class="text-xs text-gray-500">Bookmarks</p>
          </div>
          <div class="bg-gray-50 rounded-lg p-3">
            <p class="text-2xl font-bold text-gray-900">
              {folderCount ?? "..."}
            </p>
            <p class="text-xs text-gray-500">Folders</p>
          </div>
        </div>
        <p class="text-xs text-gray-400 mt-2">
          Configure your AI provider in
          <button
            class="text-indigo-600 underline"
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
          <p class="text-sm text-gray-600">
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
              onclick={() => organize("all")}
              class="w-full px-4 py-2 text-sm font-medium rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50"
            >
              Re-organize All Bookmarks
            </button>
          </div>
          {#if orgError}
            <p class="text-sm text-amber-600 bg-amber-50 p-3 rounded-md">
              {orgError}
            </p>
          {/if}
        {:else if orgState === "loading"}
          <div class="flex flex-col items-center py-8 space-y-3">
            <div
              class="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"
            ></div>
            <p class="text-sm text-gray-500">
              AI is analyzing your bookmarks...
            </p>
            <p class="text-xs text-gray-400">This may take a moment</p>
          </div>
        {:else if orgState === "preview"}
          <h2
            class="text-xs font-semibold text-gray-500 uppercase tracking-wide"
          >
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
            <p class="text-sm text-gray-500">Moving bookmarks...</p>
          </div>
        {:else if orgState === "done"}
          <div class="space-y-3">
            {#if orgResult}
              <div class="bg-green-50 border border-green-200 p-3 rounded-md">
                <p class="text-sm font-medium text-green-800">
                  Moved {orgResult.moved} bookmarks successfully!
                </p>
              </div>
              {#if orgResult.errors.length > 0}
                <div class="bg-red-50 border border-red-200 p-3 rounded-md">
                  <p class="text-sm font-medium text-red-800 mb-1">
                    {orgResult.errors.length} errors:
                  </p>
                  {#each orgResult.errors as err}
                    <p class="text-xs text-red-600">{err}</p>
                  {/each}
                </div>
              {/if}
            {/if}
            <button
              onclick={() => {
                orgState = "idle";
                orgResult = null;
              }}
              class="w-full px-4 py-2 text-sm font-medium rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50"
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
    {:else if activeTab === "tags"}
      <TagManager />
    {/if}
  </main>
</div>
