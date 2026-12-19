<script lang="ts">
  import { t } from "~/lib/i18n/index.svelte";
  let {
    message,
    confirmLabel = t("common.confirm"),
    destructive = true,
    onconfirm,
    oncancel,
  }: {
    message: string;
    confirmLabel?: string;
    destructive?: boolean;
    onconfirm: () => void;
    oncancel: () => void;
  } = $props();
</script>

<div class="flex items-center gap-2 p-2 rounded-md border {destructive
  ? 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800'
  : 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800'}">
  <p class="flex-1 text-xs {destructive
    ? 'text-red-700 dark:text-red-300'
    : 'text-amber-700 dark:text-amber-300'}">{message}</p>
  <div class="flex gap-1 shrink-0">
    <button
      onclick={onconfirm}
      class="px-2.5 py-1 text-xs font-medium rounded {destructive
        ? 'bg-red-600 text-white hover:bg-red-700'
        : 'bg-amber-600 text-white hover:bg-amber-700'}"
    >
      {confirmLabel}
    </button>
    <button
      onclick={oncancel}
      class="px-2.5 py-1 text-xs font-medium rounded border border-gray-300 dark:border-gray-600 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
    >
      {t("common.cancel")}
    </button>
  </div>
</div>
