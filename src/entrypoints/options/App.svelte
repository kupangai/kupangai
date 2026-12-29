<script lang="ts">
  import ProviderForm from "~/components/ProviderForm.svelte";
  import ProBadge from "~/components/ui/ProBadge.svelte";
  import SupportButton from "~/components/ui/SupportButton.svelte";
  import {
    organizationSettingsStorage,
    healthCheckSettingsStorage,
    type OrganizationSettings,
    type HealthCheckSettings,
  } from "~/lib/storage/settings";
  import { sendMessage } from "~/lib/messaging";
  import { hasAllSites, requestAllSites } from "~/lib/permissions";
  import { t, getLanguagePref, setLanguage } from "~/lib/i18n/index.svelte";
  import type { LanguagePref } from "~/lib/i18n/core";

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
  let siteAccess = $state(true);

  // License state
  let licenseKey = $state("");
  let licenseActive = $state(false);
  let licenseMasked = $state<string | null>(null);
  let licenseLoading = $state(false);
  let licenseMessage = $state("");
  let licenseError = $state(false);

  async function loadSettings() {
    orgSettings = await organizationSettingsStorage.get();
    healthSettings = await healthCheckSettingsStorage.get();
    siteAccess = await hasAllSites();
    await loadLicenseStatus();
  }

  async function grantSiteAccess() {
    siteAccess = await requestAllSites();
  }

  async function togglePeriodicChecks() {
    const access = healthSettings.periodicChecks ? grantSiteAccess() : null;
    await access;
    await saveHealthSettings();
  }

  async function loadLicenseStatus() {
    const res = await sendMessage({ type: "get-license-status" });
    if (res.ok && "data" in res) {
      const data = res.data as { active: boolean; key: string | null };
      licenseActive = data.active;
      licenseMasked = data.key;
    }
  }

  async function activateLicense() {
    if (!licenseKey.trim()) return;
    licenseLoading = true;
    licenseMessage = "";
    licenseError = false;
    const res = await sendMessage({ type: "validate-license", key: licenseKey.trim() });
    if (res.ok) {
      licenseMessage = "message" in res ? (res.message as string) : t("license.activated");
      licenseError = false;
      licenseKey = "";
      await loadLicenseStatus();
    } else {
      licenseMessage = "error" in res ? (res.error as string) : t("license.activationFailed");
      licenseError = true;
    }
    licenseLoading = false;
    setTimeout(() => (licenseMessage = ""), 5000);
  }

  async function removeLicense() {
    await sendMessage({ type: "clear-license" });
    licenseActive = false;
    licenseMasked = null;
    licenseMessage = t("license.removed");
    licenseError = false;
    setTimeout(() => (licenseMessage = ""), 3000);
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

<div class="min-h-screen bg-gray-100 dark:bg-gray-950 text-gray-900 dark:text-gray-100">
  <div class="max-w-2xl mx-auto py-10 px-6">
    <!-- Header -->
    <header class="mb-10 flex items-center gap-4">
      <div class="flex items-center justify-center w-12 h-12 rounded-xl bg-indigo-600 shadow-lg shadow-indigo-500/20">
        <svg class="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
        </svg>
      </div>
      <div>
        <h1 class="text-xl font-bold">Kupangai</h1>
        <p class="text-sm text-gray-600 dark:text-gray-400">{t("options.title")}</p>
      </div>
    </header>

    {#if settingsSaved}
      <div
        class="mb-6 flex items-center gap-2 p-3 bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 rounded-lg text-sm text-green-700 dark:text-green-300"
      >
        <svg class="w-4 h-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
          <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
        </svg>
        {t("options.saved")}
      </div>
    {/if}

    <div class="space-y-6">
      <!-- Language -->
      <section class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden">
        <div class="p-6 space-y-2">
          <label for="language" class="text-sm font-semibold">{t("language.label")}</label>
          <select
            id="language"
            value={getLanguagePref()}
            onchange={(e) => setLanguage(e.currentTarget.value as LanguagePref)}
            class="block w-full"
          >
            <option value="auto">{t("language.auto")}</option>
            <option value="en">{t("language.en")}</option>
            <option value="fr">{t("language.fr")}</option>
          </select>
          <p class="text-xs text-gray-500 dark:text-gray-400">{t("language.description")}</p>
        </div>
      </section>

      <!-- AI Provider -->
      <section class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden">
        <div class="flex items-center gap-3 px-6 py-4 bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800">
          <div class="flex items-center justify-center w-8 h-8 rounded-lg bg-violet-100 dark:bg-violet-900/40">
            <svg class="w-4 h-4 text-violet-600 dark:text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M9.75 3.104v5.714a2.25 2.25 0 01-.659 1.591L5 14.5M9.75 3.104c-.251.023-.501.05-.75.082m.75-.082a24.301 24.301 0 014.5 0m0 0v5.714c0 .597.237 1.17.659 1.591L19.8 15.3M14.25 3.104c.251.023.501.05.75.082M19.8 15.3l-1.57.393A9.065 9.065 0 0112 15a9.065 9.065 0 00-6.23.693L5 14.5m14.8.8l1.402 1.402c1.232 1.232.65 3.318-1.067 3.611A48.309 48.309 0 0112 21c-2.773 0-5.491-.235-8.135-.687-1.718-.293-2.3-2.379-1.067-3.61L5 14.5" />
            </svg>
          </div>
          <h2 class="text-base font-semibold">{t("options.provider")}</h2>
        </div>
        <div class="p-6">
          <ProviderForm />
        </div>
      </section>

      <!-- Organization -->
      <section class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden">
        <div class="flex items-center gap-3 px-6 py-4 bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800">
          <div class="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-100 dark:bg-blue-900/40">
            <svg class="w-4 h-4 text-blue-600 dark:text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M2.25 12.75V12A2.25 2.25 0 014.5 9.75h15A2.25 2.25 0 0121.75 12v.75m-8.69-6.44l-2.12-2.12a1.5 1.5 0 00-1.061-.44H4.5A2.25 2.25 0 002.25 6v12a2.25 2.25 0 002.25 2.25h15A2.25 2.25 0 0021.75 18V9a2.25 2.25 0 00-2.25-2.25h-5.379a1.5 1.5 0 01-1.06-.44z" />
            </svg>
          </div>
          <h2 class="text-base font-semibold">{t("options.organization")}</h2>
        </div>
        <div class="p-6 space-y-5">
          <label class="flex items-start gap-3 group {licenseActive ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}" title={licenseActive ? undefined : t("pro.requiredTitle")}>
            <input
              type="checkbox"
              bind:checked={orgSettings.autoOrganize}
              disabled={!licenseActive}
              onchange={saveOrgSettings}
              class="mt-0.5 h-4 w-4 rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500 bg-white dark:bg-gray-800"
            />
            <div>
              <span class="text-sm font-medium group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">{t("options.autoOrganize")}</span>{#if !licenseActive}<ProBadge />{/if}
              <p class="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                {t("options.autoOrganizeDesc")}
              </p>
            </div>
          </label>

          <div class="border-t border-gray-100 dark:border-gray-800"></div>

          <label class="flex items-start gap-3 cursor-pointer group">
            <input
              type="checkbox"
              bind:checked={orgSettings.allowNewFolders}
              onchange={saveOrgSettings}
              class="mt-0.5 h-4 w-4 rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500 bg-white dark:bg-gray-800"
            />
            <div>
              <span class="text-sm font-medium group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">{t("options.allowNewFolders")}</span>
              <p class="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                {t("options.allowNewFoldersDesc")}
              </p>
            </div>
          </label>

          <div class="border-t border-gray-100 dark:border-gray-800"></div>

          <div>
            <label for="batch-size" class="block text-sm font-medium mb-1.5">
              {t("options.batchSize")}
            </label>
            <div class="flex items-center gap-3">
              <input
                id="batch-size"
                type="number"
                min="10"
                max="100"
                bind:value={orgSettings.batchSize}
                onchange={saveOrgSettings}
                class="w-24 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
              <span class="text-xs text-gray-500 dark:text-gray-400">{t("options.batchSizeUnit")}</span>
            </div>
          </div>
        </div>
      </section>

      <!-- Health Checks -->
      <section class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden">
        <div class="flex items-center gap-3 px-6 py-4 bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800">
          <div class="flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-900/40">
            <svg class="w-4 h-4 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
            </svg>
          </div>
          <h2 class="text-base font-semibold">{t("options.healthChecks")}</h2>
        </div>
        <div class="p-6 space-y-5">
          <label class="flex items-start gap-3 group {licenseActive ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}" title={licenseActive ? undefined : t("pro.requiredTitle")}>
            <input
              type="checkbox"
              bind:checked={healthSettings.periodicChecks}
              disabled={!licenseActive}
              onchange={togglePeriodicChecks}
              class="mt-0.5 h-4 w-4 rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500 bg-white dark:bg-gray-800"
            />
            <div>
              <span class="text-sm font-medium group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">{t("options.periodic")}</span>{#if !licenseActive}<ProBadge />{/if}
              <p class="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                {t("options.periodicDesc")}
              </p>
            </div>
          </label>

          {#if healthSettings.periodicChecks && !siteAccess}
            <div class="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 p-2 rounded-md space-y-1.5">
              <p>{t("error.noSiteAccess")}</p>
              <button onclick={grantSiteAccess} class="font-medium underline">{t("options.grantAccess")}</button>
            </div>
          {/if}

          {#if healthSettings.periodicChecks}
            <div class="border-t border-gray-100 dark:border-gray-800"></div>
            <div>
              <label for="check-interval" class="block text-sm font-medium mb-1.5">
                {t("options.interval")}
              </label>
              <div class="flex items-center gap-3">
                <input
                  id="check-interval"
                  type="number"
                  min="1"
                  max="720"
                  bind:value={healthSettings.checkIntervalHours}
                  onchange={saveHealthSettings}
                  class="w-24 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />
                <span class="text-xs text-gray-500 dark:text-gray-400">{t("options.intervalUnit")}</span>
              </div>
            </div>
          {/if}

          <div class="border-t border-gray-100 dark:border-gray-800"></div>

          <div>
            <label for="timeout" class="block text-sm font-medium mb-1.5">
              {t("options.timeout")}
            </label>
            <div class="flex items-center gap-3">
              <input
                id="timeout"
                type="number"
                min="1000"
                max="30000"
                step="1000"
                bind:value={healthSettings.timeoutMs}
                onchange={saveHealthSettings}
                class="w-28 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
              <span class="text-xs text-gray-500 dark:text-gray-400">{t("options.timeoutUnit")}</span>
            </div>
          </div>
        </div>
      </section>

      <!-- License -->
      <section class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden">
        <div class="flex items-center gap-3 px-6 py-4 bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800">
          <div class="flex items-center justify-center w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/40">
            <svg class="w-4 h-4 text-amber-600 dark:text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 5.25a3 3 0 013 3m3 0a6 6 0 01-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1121.75 8.25z" />
            </svg>
          </div>
          <div class="flex items-center gap-2">
            <h2 class="text-base font-semibold">Kupangai Pro</h2>
            {#if licenseActive}
              <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-400">
                <svg class="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7" />
                </svg>
                {t("license.active")}
              </span>
            {/if}
          </div>
        </div>
        <div class="p-6 space-y-4">
          {#if licenseActive}
            <div class="flex items-center justify-between">
              <div>
                <p class="text-sm font-medium">{t("license.key")}</p>
                <p class="text-xs text-gray-500 dark:text-gray-400 font-mono mt-0.5">{licenseMasked}</p>
              </div>
              <button
                onclick={removeLicense}
                class="px-3 py-1.5 text-xs font-medium rounded-md border border-red-300 dark:border-red-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
              >
                {t("common.remove")}
              </button>
            </div>
            <p class="text-xs text-gray-500 dark:text-gray-400">
              {t("license.allUnlocked")}
            </p>
          {:else}
            <p class="text-sm text-gray-600 dark:text-gray-400">
              {t("license.unlock")}
            </p>
            <div class="flex gap-2">
              <input
                type="text"
                bind:value={licenseKey}
                placeholder={t("license.placeholder")}
                class="flex-1 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 font-mono"
              />
              <button
                onclick={activateLicense}
                disabled={licenseLoading || !licenseKey.trim()}
                class="px-4 py-2 text-sm font-medium rounded-md bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors"
              >
                {licenseLoading ? t("license.validating") : t("license.activate")}
              </button>
            </div>
            <div class="flex items-center justify-between gap-3">
              <SupportButton />
            </div>
            <p class="text-xs text-gray-500 dark:text-gray-400">
              {t("license.getAt")} <a href="https://kupang.ai" target="_blank" rel="noopener" class="text-indigo-600 dark:text-indigo-400 underline">kupang.ai</a>
            </p>
          {/if}
          {#if licenseMessage}
            <p class="text-xs p-2 rounded {licenseError
              ? 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/30'
              : 'text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-900/30'}">
              {licenseMessage}
            </p>
          {/if}
        </div>
      </section>

      <!-- About -->
      <section class="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-hidden">
        <div class="flex items-center gap-3 px-6 py-4 bg-gray-50 dark:bg-gray-900 border-b border-gray-200 dark:border-gray-800">
          <div class="flex items-center justify-center w-8 h-8 rounded-lg bg-gray-100 dark:bg-gray-800">
            <svg class="w-4 h-4 text-gray-600 dark:text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
              <path stroke-linecap="round" stroke-linejoin="round" d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12V8.25z" />
            </svg>
          </div>
          <h2 class="text-base font-semibold">{t("about.title")}</h2>
        </div>
        <div class="p-6 space-y-3">
          <div class="flex items-center gap-3">
            <div class="flex items-center justify-center w-10 h-10 rounded-lg bg-indigo-600">
              <svg class="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
                <path stroke-linecap="round" stroke-linejoin="round" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
              </svg>
            </div>
            <div>
              <p class="text-sm font-semibold">Kupangai</p>
              <p class="text-xs text-gray-500 dark:text-gray-400">{t("about.tagline")}</p>
            </div>
          </div>

          <div class="border-t border-gray-100 dark:border-gray-800"></div>

          <dl class="text-xs space-y-2">
            <div class="flex justify-between">
              <dt class="text-gray-500 dark:text-gray-400">{t("about.version")}</dt>
              <dd class="font-mono font-medium">{__GIT_TAG__ || "0.1.0"}</dd>
            </div>
            <div class="flex justify-between">
              <dt class="text-gray-500 dark:text-gray-400">{t("about.build")}</dt>
              <dd class="font-mono font-medium text-gray-600 dark:text-gray-300" title={__COMMIT_SHA__}>{__COMMIT_SHA_SHORT__ || "dev"}</dd>
            </div>
            {#if __GIT_TAG__}
              <div class="flex justify-between">
                <dt class="text-gray-500 dark:text-gray-400">{t("about.tag")}</dt>
                <dd class="font-mono font-medium">{__GIT_TAG__}</dd>
              </div>
            {/if}
          </dl>

          <div class="border-t border-gray-100 dark:border-gray-800"></div>

          <div class="flex flex-wrap gap-3 text-xs">
            <a href="https://kupang.ai" target="_blank" rel="noopener" class="text-indigo-600 dark:text-indigo-400 hover:underline">{t("about.website")}</a>
            <a href="https://github.com/kupangai/kupangai" target="_blank" rel="noopener" class="text-indigo-600 dark:text-indigo-400 hover:underline">{t("about.source")}</a>
            <a href="https://github.com/kupangai/kupangai/issues" target="_blank" rel="noopener" class="text-indigo-600 dark:text-indigo-400 hover:underline">{t("about.bug")}</a>
          </div>

          <p class="text-[10px] text-gray-500 dark:text-gray-400">
            {t("about.license")}
          </p>
        </div>
      </section>
    </div>
  </div>
</div>
