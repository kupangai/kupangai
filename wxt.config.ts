import { defineConfig } from "wxt";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  srcDir: "src",
  modules: ["@wxt-dev/module-svelte"],
  vite: () => ({
    plugins: [tailwindcss()],
    define: {
      __POLAR_ORG_ID__: JSON.stringify(process.env.POLAR_ORG_ID ?? ""),
    },
  }),
  manifest: {
    name: "Kupangai",
    description:
      "AI-powered bookmark organizer that categorizes, detects broken links, finds duplicates, and auto-organizes your bookmarks",
    permissions: ["bookmarks", "storage", "alarms", "downloads"],
    host_permissions: ["<all_urls>"],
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
  },
});
