<script lang="ts">
  import ProBadge from "./ProBadge.svelte";
  import SupportButton from "./SupportButton.svelte";

  let { message }: { message: string } = $props();
</script>

<div class="flex items-center gap-3 p-3 rounded-md border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20">
  <p class="flex-1 text-xs text-amber-800 dark:text-amber-200">
    <ProBadge />
    {message}
  </p>
  <SupportButton />
</div>
