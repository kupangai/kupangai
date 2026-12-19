import { storage } from "wxt/utils/storage";

export type TagMap = Record<string, string[]>;

export const tagStorage = {
  async getAll(): Promise<TagMap> {
    return (await storage.getItem<TagMap>("local:bookmarkTags")) ?? {};
  },

  async getForBookmark(bookmarkId: string): Promise<string[]> {
    const all = await this.getAll();
    return all[bookmarkId] ?? [];
  },

  async setForBookmark(bookmarkId: string, tags: string[]): Promise<void> {
    const all = await this.getAll();
    if (tags.length === 0) {
      delete all[bookmarkId];
    } else {
      all[bookmarkId] = tags;
    }
    await storage.setItem("local:bookmarkTags", all);
  },

  async addTag(bookmarkId: string, tag: string): Promise<void> {
    const tags = await this.getForBookmark(bookmarkId);
    if (!tags.includes(tag)) {
      tags.push(tag);
      await this.setForBookmark(bookmarkId, tags);
    }
  },

  async removeTag(bookmarkId: string, tag: string): Promise<void> {
    const tags = await this.getForBookmark(bookmarkId);
    await this.setForBookmark(
      bookmarkId,
      tags.filter((t) => t !== tag),
    );
  },

  async getAllTags(): Promise<string[]> {
    const all = await this.getAll();
    const tagSet = new Set<string>();
    for (const tags of Object.values(all)) {
      for (const tag of tags) {
        tagSet.add(tag);
      }
    }
    return [...tagSet].sort();
  },

  async getBookmarksByTag(tag: string): Promise<string[]> {
    const all = await this.getAll();
    return Object.entries(all)
      .filter(([, tags]) => tags.includes(tag))
      .map(([id]) => id);
  },

  async replaceBatch(batch: Record<string, string[]>): Promise<void> {
    const all = await this.getAll();
    for (const [id, tags] of Object.entries(batch)) {
      if (tags.length > 0) all[id] = [...new Set(tags)];
    }
    await storage.setItem("local:bookmarkTags", all);
  },

  async setBatch(batch: Record<string, string[]>): Promise<void> {
    const all = await this.getAll();
    for (const [id, tags] of Object.entries(batch)) {
      const existing = all[id] ?? [];
      const merged = [...new Set([...existing, ...tags])];
      if (merged.length > 0) {
        all[id] = merged;
      }
    }
    await storage.setItem("local:bookmarkTags", all);
  },
};
