<script lang="ts" module>
  export interface BulkAction {
    id: string;
    label: string;
    tone?: "danger" | "primary";
    disabled?: boolean;
    title?: string;
    /** When set, the action asks for confirmation before running. */
    confirm?: string;
    confirmLabel?: string;
    run: () => void;
  }

  export interface MoveFolder {
    id: string;
    path: string;
  }
</script>

<script lang="ts">
  import { sendMessage } from "~/lib/messaging";
  import { t } from "~/lib/i18n/index.svelte";
  import { selectedAmong } from "~/lib/selection";
  import type { FolderNode } from "~/lib/bookmarks/tree";
  import ConfirmBar from "~/components/ui/ConfirmBar.svelte";

  let {
    query = $bindable(""),
    placeholder = t("list.filter"),
    filterable = true,
    ids = null,
    selected = $bindable(new Set<string>()),
    confirming = $bindable(null),
    actions = [],
    onmove,
    disabled = false,
  }: {
    query?: string;
    placeholder?: string;
    filterable?: boolean;
    /** IDs of the items matching the filter; null for a list without selection. */
    ids?: string[] | null;
    selected?: Set<string>;
    /** ID of the action awaiting confirmation. */
    confirming?: string | null;
    actions?: BulkAction[];
    onmove?: (folder: MoveFolder) => void;
    disabled?: boolean;
  } = $props();

  let count = $derived(ids ? selectedAmong(selected, ids).length : 0);
  let allSelected = $derived(!!ids && ids.length > 0 && count === new Set(ids).size);
  let pending = $derived(actions.find((a) => a.id === confirming));

  let folders = $state<MoveFolder[]>([]);
  let moveTarget = $state("");

  function flattenFolders(nodes: FolderNode[], out: MoveFolder[] = []) {
    for (const n of nodes) {
      if (n.path) out.push({ id: n.id, path: n.path });
      flattenFolders(n.children, out);
    }
    return out;
  }

  async function loadFolders() {
    const res = await sendMessage({ type: "get-bookmark-tree" });
    if (res.ok && "data" in res) folders = flattenFolders((res.data as { folders: FolderNode[] }).folders);
  }

  // Folders are only needed once something can be moved
  let hasSelection = $derived(count > 0);
  $effect(() => {
    if (onmove && hasSelection) loadFolders();
    if (!hasSelection) {
      confirming = null;
      moveTarget = "";
    }
  });

  function toggleAll() {
    const next = new Set(selected);
    for (const id of ids ?? []) {
      if (allSelected) next.delete(id);
      else next.add(id);
    }
    selected = next;
  }

  function choose(action: BulkAction) {
    if (action.confirm) confirming = action.id;
    else action.run();
  }

  function confirmPending() {
    // Read before closing the bar: `pending` follows `confirming`
    const run = pending?.run;
    confirming = null;
    run?.();
  }

  function move() {
    const target = folders.find((f) => f.id === moveTarget);
    if (target) onmove?.(target);
  }

  const tones = {
    danger: "bg-red-600 text-white hover:bg-red-700",
    primary: "bg-indigo-600 text-white hover:bg-indigo-700",
    neutral: "border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800",
  };
</script>

<div class="space-y-2">
  {#if filterable}
    <input
      type="search"
      bind:value={query}
      {placeholder}
      aria-label={placeholder}
      class="block w-full !py-1 !text-xs text-gray-900 dark:text-gray-100"
    />
  {/if}

  {#if ids && ids.length > 0}
    <div class="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400">
      <label class="flex items-center gap-1.5 cursor-pointer">
        <input
          type="checkbox"
          checked={allSelected}
          indeterminate={count > 0 && !allSelected}
          onchange={toggleAll}
          {disabled}
        />
        {t("list.selectAll", { count: new Set(ids).size })}
      </label>
      {#if count > 0}
        <span class="ml-auto font-medium">{t("list.selected", { count })}</span>
        <button
          onclick={() => (selected = new Set())}
          class="text-indigo-600 dark:text-indigo-400 hover:underline"
        >
          {t("list.unselectAll")}
        </button>
      {/if}
    </div>
  {/if}

  {#if count > 0}
    {#if pending?.confirm}
      <ConfirmBar
        message={pending.confirm}
        confirmLabel={pending.confirmLabel ?? pending.label}
        destructive={pending.tone === "danger"}
        onconfirm={confirmPending}
        oncancel={() => (confirming = null)}
      />
    {:else}
      <div class="flex flex-wrap items-center gap-2">
        {#each actions as action (action.id)}
          <button
            onclick={() => choose(action)}
            disabled={disabled || action.disabled}
            title={action.title}
            class="px-3 py-1.5 text-xs font-medium rounded-md disabled:opacity-50 {tones[action.tone ?? 'neutral']}"
          >
            {action.label}
          </button>
        {/each}
        {#if onmove}
          <select
            bind:value={moveTarget}
            aria-label={t("list.moveTo")}
            class="flex-1 min-w-32 !py-1.5 !px-1.5 !text-xs text-gray-700 dark:text-gray-300"
          >
            <option value="">{t("list.moveTo")}</option>
            {#each folders as f (f.id)}
              <option value={f.id}>{f.path}</option>
            {/each}
          </select>
          <button
            onclick={move}
            disabled={disabled || !moveTarget}
            class="px-3 py-1.5 text-xs font-medium rounded-md disabled:opacity-50 {tones.primary}"
          >
            {t("list.move")}
          </button>
        {/if}
      </div>
    {/if}
  {/if}
</div>
