import { storage } from "wxt/utils/storage";
import type { BrowseFilter } from "~/lib/bookmarks/insights";

export interface UiState {
  tab: string;
  browse: BrowseFilter | null;
}

const SESSION_KEY = "session:uiState";
const LOCAL_KEY = "local:uiState";

/**
 * Where the user was in the popup/side panel, so reopening it (or the popup
 * closing when a link opens a tab) puts them back. Uses session storage so it
 * resets with the browser session, and falls back to local storage where the
 * session area is unavailable.
 */
export const uiStateStorage = {
  async get(): Promise<UiState | null> {
    try {
      return await storage.getItem<UiState>(SESSION_KEY);
    } catch {
      try {
        return await storage.getItem<UiState>(LOCAL_KEY);
      } catch {
        return null;
      }
    }
  },

  async set(state: UiState): Promise<void> {
    try {
      await storage.setItem(SESSION_KEY, state);
    } catch {
      try {
        await storage.setItem(LOCAL_KEY, state);
      } catch {
        // Persistence is best-effort
      }
    }
  },
};

/** Whether the dashboard Insights section is expanded. A preference, so it persists across sessions. */
const INSIGHTS_KEY = "local:insightsOpen";

export const insightsOpenStorage = {
  async get(): Promise<boolean> {
    try {
      return (await storage.getItem<boolean>(INSIGHTS_KEY)) ?? true;
    } catch {
      return true;
    }
  },

  async set(open: boolean): Promise<void> {
    try {
      await storage.setItem(INSIGHTS_KEY, open);
    } catch {
      // Best-effort
    }
  },
};
