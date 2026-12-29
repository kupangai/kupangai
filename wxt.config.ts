import { defineConfig } from "wxt";
import tailwindcss from "@tailwindcss/vite";
import { execSync } from "node:child_process";

function git(cmd: string): string {
  try {
    return execSync(`git ${cmd}`, { encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] }).trim();
  } catch {
    return "";
  }
}

export default defineConfig({
  srcDir: "src",
  modules: ["@wxt-dev/module-svelte"],
  zip: {
    // The sources zip goes to Mozilla and is built from the folder, not from git,
    // so ignored local files have to be excluded here too
    excludeSources: ["mise.local.toml", "screenshots-out/**", "store-screenshots/**", "test-results/**", "playwright-report/**"],
  },
  vite: () => ({
    plugins: [tailwindcss()],
    define: {
      __POLAR_ORG_ID__: JSON.stringify(process.env.POLAR_ORG_ID ?? ""),
      // Overridable only for E2E builds, which point it at a local mock server
      __POLAR_VALIDATION_URL__: JSON.stringify(
        process.env.POLAR_VALIDATION_URL ?? "https://api.polar.sh/v1/customer-portal/license-keys/validate",
      ),
      __COMMIT_SHA__: JSON.stringify(git("rev-parse HEAD")),
      __COMMIT_SHA_SHORT__: JSON.stringify(git("rev-parse --short HEAD")),
      __GIT_TAG__: JSON.stringify(git("describe --tags --exact-match HEAD") || ""),
    },
  }),
  manifest: ({ browser, manifestVersion }) => ({
    name: "Kupangai",
    description:
      "AI-powered bookmark organizer that categorizes, detects broken links, finds duplicates, and auto-organizes your bookmarks",
    permissions: ["bookmarks", "storage", "alarms", "downloads"],
    // Host access is requested at runtime, when a feature first needs it (see
    // src/lib/permissions.ts). E2E builds get it up front: nothing can click the prompt.
    ...(process.env.E2E_GRANT_HOSTS
      ? { host_permissions: ["<all_urls>"] }
      : manifestVersion === 3
        ? { optional_host_permissions: ["<all_urls>"] }
        : { optional_permissions: ["<all_urls>"] }),
    icons: {
      16: "icons/icon-16.png",
      32: "icons/icon-32.png",
      48: "icons/icon-48.png",
      128: "icons/icon-128.png",
    },
    commands: {
      _execute_action: {
        suggested_key: {
          default: "Alt+Shift+B",
          mac: "Alt+Shift+B",
        },
        description: "Open Kupangai",
      },
    },
    // Firefox only: a stable add-on ID is required for signing and AMO, and it
    // can never change once published. Data-collection disclosure is mandatory
    // for new AMO submissions (see https://kupang.ai/privacy/).
    ...(browser === "firefox"
      ? {
          browser_specific_settings: {
            gecko: {
              id: "kupangai@kupang.ai",
              data_collection_permissions: {
                required: ["bookmarksInfo", "authenticationInfo"],
              },
            },
          },
        }
      : {}),
  }),
});
