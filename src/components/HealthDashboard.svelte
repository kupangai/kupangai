<script lang="ts">
  import { sendMessage } from "~/lib/messaging";

  interface HealthItem {
    bookmarkId: string;
    bookmarkTitle: string;
    bookmarkUrl: string;
    parentPath: string;
    status: string;
    httpStatus?: number;
    error?: string;
  }

  type State = "idle" | "checking" | "done";

  let state: State = $state("idle");
  let results = $state<HealthItem[]>([]);
  let error = $state("");
  let filter = $state<"all" | "broken" | "redirect" | "timeout" | "error">(
    "all",
  );

  let summary = $derived({
    total: results.length,
    alive: results.filter((r) => r.status === "alive").length,
    broken: results.filter((r) => r.status === "broken").length,
    redirect: results.filter((r) => r.status === "redirect").length,
    timeout: results.filter((r) => r.status === "timeout").length,
    error: results.filter((r) => r.status === "error").length,
  });

  let filteredResults = $derived(
    filter === "all"
      ? results.filter((r) => r.status !== "alive")
      : results.filter((r) => r.status === filter),
  );

  async function runCheck() {
    state = "checking";
    error = "";
    results = [];

    const res = await sendMessage({ type: "check-health" });
    if (res.ok && "data" in res) {
      results = (res.data as { results: HealthItem[] }).results;
      state = "done";
    } else {
      error = "error" in res ? (res.error as string) : "Check failed";
      state = "idle";
    }
  }

  async function deleteBookmark(id: string) {
    const res = await sendMessage({ type: "delete-bookmarks", ids: [id] });
    if (res.ok) {
      results = results.filter((r) => r.bookmarkId !== id);
    }
  }

  let waybackLoading = $state<Record<string, boolean>>({});
  let waybackUrls = $state<Record<string, string | null>>({});

  async function findWayback(url: string, bookmarkId: string) {
    waybackLoading[bookmarkId] = true;
    const res = await sendMessage({ type: "check-wayback", url });
    if (res.ok && "data" in res) {
      waybackUrls[bookmarkId] =
        (res.data as { waybackUrl: string | null }).waybackUrl;
    }
    waybackLoading[bookmarkId] = false;
  }

  const statusColors: Record<string, string> = {
    alive: "text-green-600 bg-green-50",
    broken: "text-red-600 bg-red-50",
    redirect: "text-amber-600 bg-amber-50",
    timeout: "text-orange-600 bg-orange-50",
    error: "text-red-600 bg-red-50",
  };
</script>

<div class="space-y-4">
  {#if state === "idle"}
    <p class="text-sm text-gray-600">
      Check all your bookmarks for broken links, redirects, and timeouts.
    </p>
    <button
      onclick={runCheck}
      class="w-full px-4 py-2 text-sm font-medium rounded-md bg-indigo-600 text-white hover:bg-indigo-700"
    >
      Run Health Check
    </button>
    {#if error}
      <p class="text-sm text-red-600 bg-red-50 p-3 rounded-md">{error}</p>
    {/if}
  {:else if state === "checking"}
    <div class="flex flex-col items-center py-8 space-y-3">
      <div
        class="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin"
      ></div>
      <p class="text-sm text-gray-500">Checking bookmark URLs...</p>
      <p class="text-xs text-gray-400">
        This may take a while for large collections
      </p>
    </div>
  {:else}
    <div class="grid grid-cols-4 gap-2 text-center">
      <div class="bg-green-50 rounded p-2">
        <p class="text-lg font-bold text-green-700">{summary.alive}</p>
        <p class="text-[10px] text-green-600">Alive</p>
      </div>
      <div class="bg-red-50 rounded p-2">
        <p class="text-lg font-bold text-red-700">{summary.broken}</p>
        <p class="text-[10px] text-red-600">Broken</p>
      </div>
      <div class="bg-amber-50 rounded p-2">
        <p class="text-lg font-bold text-amber-700">{summary.redirect}</p>
        <p class="text-[10px] text-amber-600">Redirect</p>
      </div>
      <div class="bg-orange-50 rounded p-2">
        <p class="text-lg font-bold text-orange-700">
          {summary.timeout + summary.error}
        </p>
        <p class="text-[10px] text-orange-600">Errors</p>
      </div>
    </div>

    <div class="flex gap-1">
      {#each [
        { id: "all" as const, label: "Issues" },
        { id: "broken" as const, label: "Broken" },
        { id: "redirect" as const, label: "Redirects" },
        { id: "timeout" as const, label: "Timeouts" },
      ] as f}
        <button
          class="px-2 py-1 text-xs rounded {filter === f.id
            ? 'bg-indigo-100 text-indigo-700'
            : 'text-gray-500 hover:bg-gray-100'}"
          onclick={() => (filter = f.id)}
        >
          {f.label}
        </button>
      {/each}
    </div>

    <div class="max-h-[280px] overflow-y-auto space-y-1">
      {#each filteredResults as item}
        <div class="p-2 rounded border border-gray-100 hover:bg-gray-50">
          <div class="flex items-start justify-between gap-2">
            <div class="min-w-0 flex-1">
              <p class="text-sm font-medium text-gray-900 truncate">
                {item.bookmarkTitle}
              </p>
              <p class="text-xs text-gray-400 truncate">{item.bookmarkUrl}</p>
              <span
                class="inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] font-medium {statusColors[
                  item.status
                ]}"
              >
                {item.status.toUpperCase()}
                {item.httpStatus ? ` (${item.httpStatus})` : ""}
              </span>
            </div>
            <div class="flex gap-1 shrink-0">
              {#if item.status === "broken" || item.status === "error"}
                <button
                  onclick={() =>
                    findWayback(item.bookmarkUrl, item.bookmarkId)}
                  disabled={waybackLoading[item.bookmarkId]}
                  class="px-2 py-1 text-[10px] rounded border border-gray-200 text-gray-600 hover:bg-gray-100 disabled:opacity-50"
                  title="Find archived version"
                >
                  {waybackLoading[item.bookmarkId] ? "..." : "Archive"}
                </button>
              {/if}
              <button
                onclick={() => deleteBookmark(item.bookmarkId)}
                class="px-2 py-1 text-[10px] rounded border border-red-200 text-red-600 hover:bg-red-50"
                title="Delete bookmark"
              >
                Delete
              </button>
            </div>
          </div>
          {#if waybackUrls[item.bookmarkId] !== undefined}
            <div class="mt-1 text-xs">
              {#if waybackUrls[item.bookmarkId]}
                <a
                  href={waybackUrls[item.bookmarkId]}
                  target="_blank"
                  rel="noopener noreferrer"
                  class="text-indigo-600 underline"
                >
                  View archived version
                </a>
              {:else}
                <span class="text-gray-400">No archive found</span>
              {/if}
            </div>
          {/if}
        </div>
      {/each}
      {#if filteredResults.length === 0}
        <p class="text-sm text-gray-400 text-center py-4">
          No issues found!
        </p>
      {/if}
    </div>

    <button
      onclick={() => {
        state = "idle";
        results = [];
      }}
      class="w-full px-3 py-2 text-sm font-medium rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50"
    >
      Back
    </button>
  {/if}
</div>
