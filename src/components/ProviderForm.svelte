<script lang="ts">
  import { type ProviderConfig, PROVIDER_PRESETS } from "~/lib/ai/types";
  import { settingsStorage } from "~/lib/storage/settings";
  import { sendMessage } from "~/lib/messaging";
  import { requestOrigin } from "~/lib/permissions";
  import { t } from "~/lib/i18n/index.svelte";

  let config: ProviderConfig = $state({
    type: "openai-compatible",
    baseUrl: "",
    apiKey: "",
    model: "",
  });
  let testing = $state(false);
  let testResult: { ok: boolean; message: string } | null = $state(null);
  let saving = $state(false);
  let availableModels = $state<string[]>([]);
  let fetchingModels = $state(false);
  let modelError = $state("");

  const presets = PROVIDER_PRESETS;

  function applyPreset(type: ProviderConfig["type"]) {
    const preset = presets.find((p) => p.type === type);
    if (preset) {
      config.type = preset.type;
      config.baseUrl = preset.defaultBaseUrl;
      config.model = preset.defaultModel;
    }
    availableModels = [];
    modelError = "";
  }

  async function fetchModels() {
    if (!config.baseUrl) return;
    const access = requestOrigin(config.baseUrl);
    fetchingModels = true;
    modelError = "";
    availableModels = [];
    await access;
    const res = await sendMessage({ type: "list-models", config });
    if (res.ok && "data" in res) {
      availableModels = (res.data as { models: string[] }).models;
      if (availableModels.length === 0) {
        modelError = t("provider.noModels");
      }
    } else {
      modelError = "error" in res ? (res.error as string) : t("provider.fetchFailed");
    }
    fetchingModels = false;
  }

  async function loadSettings() {
    const saved = await settingsStorage.get();
    if (saved) {
      config = saved;
    }
  }

  async function save() {
    const access = requestOrigin(config.baseUrl);
    saving = true;
    try {
      await access;
      await settingsStorage.set(config);
    } finally {
      saving = false;
    }
  }

  async function testConnection() {
    const access = requestOrigin(config.baseUrl);
    testing = true;
    testResult = null;
    try {
      await access;
      const response = await sendMessage({
        type: "test-connection",
        config,
      });
      testResult = response as { ok: boolean; message: string };
    } catch (e) {
      testResult = {
        ok: false,
        message: e instanceof Error ? e.message : t("provider.unknownError"),
      };
    } finally {
      testing = false;
    }
  }

  loadSettings();
</script>

<div class="space-y-5">
  <div>
    <label for="provider-type" class="block text-sm font-medium mb-1.5">
      {t("provider.label")}
    </label>
    <select
      id="provider-type"
      bind:value={config.type}
      onchange={() => applyPreset(config.type)}
      class="w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
    >
      {#each presets as preset}
        <option value={preset.type}>{preset.label}</option>
      {/each}
    </select>
    <p class="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
      {#if config.type === "openai-compatible"}
        {t("provider.desc.openai")}
      {:else if config.type === "anthropic"}
        {t("provider.desc.anthropic")}
      {:else}
        {t("provider.desc.gemini")}
      {/if}
    </p>
  </div>

  <div class="border-t border-gray-100 dark:border-gray-800"></div>

  <div>
    <label for="base-url" class="block text-sm font-medium mb-1.5">
      {t("provider.baseUrl")}
    </label>
    <input
      id="base-url"
      type="url"
      bind:value={config.baseUrl}
      placeholder="https://api.openai.com/v1"
      class="w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
    />
  </div>

  <div>
    <label for="api-key" class="block text-sm font-medium mb-1.5">
      {t("provider.apiKey")}
    </label>
    <input
      id="api-key"
      type="password"
      bind:value={config.apiKey}
      placeholder="sk-..."
      class="w-full rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
    />
    <p class="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
      {t("provider.apiKeyHelp")}
    </p>
  </div>

  <div class="border-t border-gray-100 dark:border-gray-800"></div>

  <div>
    <label for="model" class="block text-sm font-medium mb-1.5">
      {t("provider.model")}
    </label>
    <div class="flex gap-2">
      {#if availableModels.length > 0}
        <select
          id="model"
          bind:value={config.model}
          class="flex-1 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
        >
          {#each availableModels as m}
            <option value={m}>{m}</option>
          {/each}
        </select>
      {:else}
        <input
          id="model"
          type="text"
          bind:value={config.model}
          placeholder="gpt-4o"
          class="flex-1 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
        />
      {/if}
      <button
        onclick={fetchModels}
        disabled={fetchingModels || !config.baseUrl}
        class="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-gray-100 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
        title={t("provider.fetchTitle")}
      >
        <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182M2.985 19.644l3.181-3.182" />
        </svg>
        {fetchingModels ? "..." : t("provider.fetch")}
      </button>
    </div>
    {#if modelError}
      <p class="mt-1.5 text-xs text-amber-600 dark:text-amber-400">{modelError}</p>
    {:else if availableModels.length > 0}
      <p class="mt-1.5 text-xs text-green-600 dark:text-green-400">{t("provider.modelsAvailable", { count: availableModels.length })}</p>
    {/if}
  </div>

  <div class="border-t border-gray-100 dark:border-gray-800"></div>

  <div class="flex gap-3">
    <button
      onclick={testConnection}
      disabled={testing || !config.baseUrl || !config.model}
      class="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg bg-gray-100 dark:bg-gray-800 border border-gray-300 dark:border-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
    >
      <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
        <path stroke-linecap="round" stroke-linejoin="round" d="M8.288 15.038a5.25 5.25 0 017.424 0M5.106 11.856c3.807-3.808 9.98-3.808 13.788 0M1.924 8.674c5.565-5.565 14.587-5.565 20.152 0M12 18.75h.008v.008H12v-.008z" />
      </svg>
      {testing ? t("provider.testing") : t("provider.test")}
    </button>
    <button
      onclick={save}
      disabled={saving || !config.baseUrl || !config.model}
      class="inline-flex items-center gap-1.5 px-5 py-2 text-sm font-medium rounded-lg bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm"
    >
      <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
        <path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5" />
      </svg>
      {saving ? t("common.saving") : t("common.save")}
    </button>
  </div>

  {#if testResult}
    <div
      class="flex items-start gap-2 p-3 rounded-lg text-sm {testResult.ok
        ? 'bg-green-50 dark:bg-green-900/30 text-green-700 dark:text-green-300 border border-green-200 dark:border-green-800'
        : 'bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-800'}"
    >
      {#if testResult.ok}
        <svg class="w-4 h-4 mt-0.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      {:else}
        <svg class="w-4 h-4 mt-0.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
        </svg>
      {/if}
      {testResult.message}
    </div>
  {/if}
</div>
