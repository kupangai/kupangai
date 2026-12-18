import { storage } from "wxt/utils/storage";

export type NotesMap = Record<string, string>;

export const notesStorage = {
  async getAll(): Promise<NotesMap> {
    return (await storage.getItem<NotesMap>("local:bookmarkNotes")) ?? {};
  },

  async get(bookmarkId: string): Promise<string | null> {
    const all = await this.getAll();
    return all[bookmarkId] ?? null;
  },

  async set(bookmarkId: string, note: string): Promise<void> {
    const all = await this.getAll();
    if (note) {
      all[bookmarkId] = note;
    } else {
      delete all[bookmarkId];
    }
    await storage.setItem("local:bookmarkNotes", all);
  },

  async setBatch(notes: Record<string, string>): Promise<void> {
    const all = await this.getAll();
    Object.assign(all, notes);
    await storage.setItem("local:bookmarkNotes", all);
  },
};
