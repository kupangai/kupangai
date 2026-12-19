import { trSync } from "~/lib/i18n/background";
import { storage } from "wxt/utils/storage";

export interface LicenseInfo {
  key: string;
  status: "active" | "inactive" | "unknown";
  validatedAt: number;
}

export const LICENSE_KEY = "local:license";
export const SUPPORT_URL = "https://kupang.ai";
const VALIDATION_URL =
  "https://api.polar.sh/v1/customer-portal/license-keys/validate";
const REVALIDATION_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours

export type PremiumFeature =
  | "auto-organize"
  | "organize-all"
  | "ai-tags"
  | "ai-notes"
  | "periodic-health-checks"
  | "export";

export async function getLicense(): Promise<LicenseInfo | null> {
  return storage.getItem<LicenseInfo>(LICENSE_KEY);
}

export async function setLicense(info: LicenseInfo): Promise<void> {
  await storage.setItem(LICENSE_KEY, info);
}

export async function clearLicense(): Promise<void> {
  await storage.removeItem(LICENSE_KEY);
}

export async function isPremiumActive(): Promise<boolean> {
  const license = await getLicense();
  return license?.status === "active";
}

export async function validateLicenseKey(
  key: string,
  organizationId: string,
): Promise<{ valid: boolean; error?: string }> {
  if (import.meta.env.DEV && key === "dev-pro") {
    return { valid: true };
  }

  try {
    const res = await fetch(VALIDATION_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, organization_id: organizationId }),
    });

    if (!res.ok) {
      const text = await res.text();
      return { valid: false, error: trSync("license.validationFailed", { status: res.status, body: text }) };
    }

    const data: { status: string } = await res.json();
    const valid = data.status === "granted";
    return { valid, error: valid ? undefined : trSync("license.statusIs", { status: data.status }) };
  } catch (e) {
    return {
      valid: false,
      error: e instanceof Error ? e.message : trSync("license.networkError"),
    };
  }
}

export async function revalidateIfNeeded(
  organizationId: string,
): Promise<void> {
  const license = await getLicense();
  if (!license || license.status !== "active") return;

  const elapsed = Date.now() - license.validatedAt;
  if (elapsed < REVALIDATION_INTERVAL_MS) return;

  const result = await validateLicenseKey(license.key, organizationId);
  await setLicense({
    key: license.key,
    status: result.valid ? "active" : "inactive",
    validatedAt: Date.now(),
  });
}
