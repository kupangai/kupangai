import { storage } from "wxt/utils/storage";
import { getLocale, tr } from "~/lib/i18n/background";
import { describeAction } from "~/lib/i18n/actions";

const MAX_HISTORY = 100;

export type ActionType = "move" | "delete" | "delete-folder";

export interface ActionEntry {
  id: string;
  type: ActionType;
  timestamp: number;
  description?: string;
  targetFolder?: string;
  auto?: boolean;
  bookmarkId: string;
  title: string;
  url?: string;
  originalParentId: string;
  originalIndex?: number;
}

export const historyStorage = {
  async getAll(): Promise<ActionEntry[]> {
    return (await storage.getItem<ActionEntry[]>("local:actionHistory")) ?? [];
  },

  async push(entry: Omit<ActionEntry, "id" | "timestamp">): Promise<void> {
    const entries = await this.getAll();
    entries.unshift({
      ...entry,
      id: crypto.randomUUID(),
      timestamp: Date.now(),
    });
    if (entries.length > MAX_HISTORY) {
      entries.length = MAX_HISTORY;
    }
    await storage.setItem("local:actionHistory", entries);
  },

  async undo(): Promise<{ ok: boolean; message: string }> {
    const entries = await this.getAll();
    if (entries.length === 0) {
      return { ok: false, message: await tr("history.nothing") };
    }

    const entry = entries[0]!;
    try {
      switch (entry.type) {
        case "move":
          await browser.bookmarks.move(entry.bookmarkId, {
            parentId: entry.originalParentId,
            index: entry.originalIndex,
          });
          break;
        case "delete":
        case "delete-folder":
          await browser.bookmarks.create({
            parentId: entry.originalParentId,
            title: entry.title,
            url: entry.url,
            index: entry.originalIndex,
          });
          break;
      }

      entries.shift();
      await storage.setItem("local:actionHistory", entries);
      return { ok: true, message: await tr("history.undone", { action: describeAction(await getLocale(), entry) }) };
    } catch (e) {
      return {
        ok: false,
        message: e instanceof Error ? e.message : await tr("dashboard.undoFailed"),
      };
    }
  },

  async clear(): Promise<void> {
    await storage.setItem("local:actionHistory", []);
  },
};
