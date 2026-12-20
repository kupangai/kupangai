import { storage } from "wxt/utils/storage";
import type { ProviderConfig } from "~/lib/ai/types";
import { toPlain } from "~/lib/plain";

export const settingsStorage = {
  async get(): Promise<ProviderConfig | null> {
    return storage.getItem<ProviderConfig>("local:providerConfig");
  },

  async set(config: ProviderConfig): Promise<void> {
    await storage.setItem("local:providerConfig", toPlain(config));
  },

  async clear(): Promise<void> {
    await storage.removeItem("local:providerConfig");
  },
};

export interface OrganizationSettings {
  autoOrganize: boolean;
  allowNewFolders: boolean;
  batchSize: number;
}

export const organizationSettingsStorage = {
  async get(): Promise<OrganizationSettings> {
    return (
      (await storage.getItem<OrganizationSettings>(
        "local:organizationSettings",
      )) ?? {
        autoOrganize: false,
        allowNewFolders: true,
        batchSize: 20,
      }
    );
  },

  async set(settings: OrganizationSettings): Promise<void> {
    await storage.setItem("local:organizationSettings", toPlain(settings));
  },
};

export interface HealthCheckSettings {
  periodicChecks: boolean;
  checkIntervalHours: number;
  timeoutMs: number;
}

export const healthCheckSettingsStorage = {
  async get(): Promise<HealthCheckSettings> {
    return (
      (await storage.getItem<HealthCheckSettings>(
        "local:healthCheckSettings",
      )) ?? {
        periodicChecks: false,
        checkIntervalHours: 168,
        timeoutMs: 10000,
      }
    );
  },

  async set(settings: HealthCheckSettings): Promise<void> {
    await storage.setItem("local:healthCheckSettings", toPlain(settings));
  },
};

export type LanguagePreference = "auto" | "en" | "fr";

export const languageStorage = {
  async get(): Promise<LanguagePreference> {
    return (await storage.getItem<LanguagePreference>("local:language")) ?? "auto";
  },

  async set(language: LanguagePreference): Promise<void> {
    await storage.setItem("local:language", language);
  },

  watch(cb: (language: LanguagePreference | null) => void): () => void {
    return storage.watch<LanguagePreference>("local:language", cb);
  },
};
