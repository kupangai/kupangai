<script lang="ts">
  import ProviderForm from "~/components/ProviderForm.svelte";
  import {
    organizationSettingsStorage,
    healthCheckSettingsStorage,
    type OrganizationSettings,
    type HealthCheckSettings,
  } from "~/lib/storage/settings";

  let orgSettings: OrganizationSettings = $state({
    autoOrganize: false,
    allowNewFolders: true,
    batchSize: 50,
  });

  let healthSettings: HealthCheckSettings = $state({
    periodicChecks: false,
    checkIntervalHours: 168,
    timeoutMs: 10000,
  });

  let settingsSaved = $state(false);

  async function loadSettings() {
    orgSettings = await organizationSettingsStorage.get();
    healthSettings = await healthCheckSettingsStorage.get();
  }

  async function saveOrgSettings() {
    await organizationSettingsStorage.set(orgSettings);
    flash();
  }

  async function saveHealthSettings() {
    await healthCheckSettingsStorage.set(healthSettings);
    flash();
  }

  function flash() {
    settingsSaved = true;
    setTimeout(() => (settingsSaved = false), 2000);
  }

  loadSettings();
</script>

<div class="min-h-screen bg-gray-50 dark:bg-gray-900">
  <div class="max-w-2xl mx-auto py-8 px-4">
    <header class="mb-8">
      <h1 class="text-2xl font-bold text-gray-900 dark:text-gray-100">
        Bookmarks AI Organizer
      </h1>
      <p class="text-sm text-gray-500 dark:text-gray-400 mt-1">Settings</p>
    </header>

    {#if settingsSaved}
      <div
        class="mb-4 p-3 bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 rounded-md text-sm text-green-800 dark:text-green-300 transition-opacity"
      >
        Settings saved!
      </div>
    {/if}

    <div class="space-y-8">
      <section class="bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 p-6">
        <h2 class="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">AI Provider</h2>
        <ProviderForm />
      </section>

      <section class="bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 p-6">
        <h2 class="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">Organization</h2>
        <div class="space-y-4">
          <label class="flex items-center gap-3">
            <input
              type="checkbox"
              bind:checked={orgSettings.autoOrganize}
              onchange={saveOrgSettings}
              class="rounded border-gray-300 dark:border-gray-600 text-indigo-600"
            />
            <div>
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Auto-organize new bookmarks</span>
              <p class="text-xs text-gray-500 dark:text-gray-400">
                Automatically categorize bookmarks when you add them
              </p>
            </div>
          </label>
          <label class="flex items-center gap-3">
            <input
              type="checkbox"
              bind:checked={orgSettings.allowNewFolders}
              onchange={saveOrgSettings}
              class="rounded border-gray-300 dark:border-gray-600 text-indigo-600"
            />
            <div>
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Allow creating new folders</span>
              <p class="text-xs text-gray-500 dark:text-gray-400">
                Let AI create new folders if no existing one fits
              </p>
            </div>
          </label>
          <div>
            <label for="batch-size" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Batch size (bookmarks per AI request)
            </label>
            <input
              id="batch-size"
              type="number"
              min="10"
              max="100"
              bind:value={orgSettings.batchSize}
              onchange={saveOrgSettings}
              class="w-24 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
            />
          </div>
        </div>
      </section>

      <section class="bg-white dark:bg-gray-800 rounded-lg shadow-sm border border-gray-200 dark:border-gray-700 p-6">
        <h2 class="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-4">Health Checks</h2>
        <div class="space-y-4">
          <label class="flex items-center gap-3">
            <input
              type="checkbox"
              bind:checked={healthSettings.periodicChecks}
              onchange={saveHealthSettings}
              class="rounded border-gray-300 dark:border-gray-600 text-indigo-600"
            />
            <div>
              <span class="text-sm font-medium text-gray-700 dark:text-gray-300">Periodic link checking</span>
              <p class="text-xs text-gray-500 dark:text-gray-400">
                Automatically check for broken bookmarks on a schedule
              </p>
            </div>
          </label>
          {#if healthSettings.periodicChecks}
            <div>
              <label for="check-interval" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                Check interval (hours)
              </label>
              <input
                id="check-interval"
                type="number"
                min="1"
                max="720"
                bind:value={healthSettings.checkIntervalHours}
                onchange={saveHealthSettings}
                class="w-24 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          {/if}
          <div>
            <label for="timeout" class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              Request timeout (ms)
            </label>
            <input
              id="timeout"
              type="number"
              min="1000"
              max="30000"
              step="1000"
              bind:value={healthSettings.timeoutMs}
              onchange={saveHealthSettings}
              class="w-28 rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-gray-100 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500"
            />
          </div>
        </div>
      </section>

      <footer class="text-center text-xs text-gray-400 dark:text-gray-500 py-4">
        Bookmarks AI Organizer v0.1.0
      </footer>
    </div>
  </div>
</div>
