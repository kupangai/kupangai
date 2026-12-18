<script lang="ts">
  import { type ProviderConfig, PROVIDER_PRESETS } from "~/lib/ai/types";
  import { settingsStorage } from "~/lib/storage/settings";

  let config: ProviderConfig = $state({
    type: "openai-compatible",
    baseUrl: "",
    apiKey: "",
    model: "",
  });
  let testing = $state(false);
  let testResult: { ok: boolean; message: string } | null = $state(null);
  let saving = $state(false);

  const presets = PROVIDER_PRESETS;

  function applyPreset(type: ProviderConfig["type"]) {
    const preset = presets.find((p) => p.type === type);
    if (preset) {
      config.type = preset.type;
      config.baseUrl = preset.defaultBaseUrl;
      config.model = preset.defaultModel;
    }
  }

  async function loadSettings() {
    const saved = await settingsStorage.get();
    if (saved) {
      config = saved;
    }
  }

  async function save() {
    saving = true;
    try {
      await settingsStorage.set(config);
    } finally {
      saving = false;
    }
  }

  async function testConnection() {
    testing = true;
    testResult = null;
    try {
      const response = await browser.runtime.sendMessage({
        type: "test-connection",
        config,
      });
      testResult = response;
    } catch (e) {
      testResult = {
        ok: false,
        message: e instanceof Error ? e.message : "Unknown error",
      };
    } finally {
      testing = false;
    }
  }

  loadSettings();
</script>

<div class="space-y-4">
  <div>
    <label for="provider-type" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
      Provider
    </label>
    <select
      id="provider-type"
      bind:value={config.type}
      onchange={() => applyPreset(config.type)}
      class="w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
    >
      {#each presets as preset}
        <option value={preset.type}>{preset.label}</option>
      {/each}
    </select>
    <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
      {#if config.type === "openai-compatible"}
        Works with OpenAI, Ollama, LocalAI, LM Studio, vLLM, Groq, OpenRouter, and more.
      {:else if config.type === "anthropic"}
        Anthropic Messages API (Claude models).
      {:else}
        Google Generative AI API (Gemini models).
      {/if}
    </p>
  </div>

  <div>
    <label for="base-url" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
      Base URL
    </label>
    <input
      id="base-url"
      type="url"
      bind:value={config.baseUrl}
      placeholder="https://api.openai.com/v1"
      class="w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
    />
  </div>

  <div>
    <label for="api-key" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
      API Key
    </label>
    <input
      id="api-key"
      type="password"
      bind:value={config.apiKey}
      placeholder="sk-..."
      class="w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
    />
    <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
      Stored locally in your browser. Leave empty for local providers that don't require a key.
    </p>
  </div>

  <div>
    <label for="model" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
      Model
    </label>
    <input
      id="model"
      type="text"
      bind:value={config.model}
      placeholder="gpt-4o"
      class="w-full rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
    />
  </div>

  <div class="flex gap-3 pt-2">
    <button
      onclick={testConnection}
      disabled={testing || !config.baseUrl || !config.model}
      class="px-4 py-2 text-sm font-medium rounded-md border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed"
    >
      {testing ? "Testing..." : "Test Connection"}
    </button>
    <button
      onclick={save}
      disabled={saving || !config.baseUrl || !config.model}
      class="px-4 py-2 text-sm font-medium rounded-md bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
    >
      {saving ? "Saving..." : "Save"}
    </button>
  </div>

  {#if testResult}
    <div
      class="p-3 rounded-md text-sm {testResult.ok
        ? 'bg-green-50 dark:bg-green-900/30 text-green-800 dark:text-green-300 border border-green-200 dark:border-green-800'
        : 'bg-red-50 dark:bg-red-900/30 text-red-800 dark:text-red-300 border border-red-200 dark:border-red-800'}"
    >
      {testResult.message}
    </div>
  {/if}
</div>
