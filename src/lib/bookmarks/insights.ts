import type { FlatBookmark } from "./tree";

export const LARGE_FOLDER_THRESHOLD = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface BookmarkInsights {
  topFolders: { path: string; count: number }[];
  largeFolders: number;
  topDomains: { domain: string; count: number }[];
  addedLast30d: number;
  olderThan2y: number;
}

export function domainOf(url: string): string | null {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return host || null;
  } catch {
    return null;
  }
}

function topN<K extends string>(counts: Map<string, number>, n: number, key: K) {
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([name, count]) => ({ [key]: name, count }) as Record<K, string> & { count: number });
}

/** Derive dashboard insights from the flat bookmark list. Pure, so it is unit-tested. */
export function computeInsights(
  bookmarks: FlatBookmark[],
  now: number = Date.now(),
  top = 5,
): BookmarkInsights {
  const folders = new Map<string, number>();
  const domains = new Map<string, number>();
  let addedLast30d = 0;
  let olderThan2y = 0;

  for (const b of bookmarks) {
    folders.set(b.parentPath, (folders.get(b.parentPath) ?? 0) + 1);
    const d = domainOf(b.url);
    if (d) domains.set(d, (domains.get(d) ?? 0) + 1);
    if (b.dateAdded) {
      const age = now - b.dateAdded;
      if (age <= 30 * DAY_MS) addedLast30d++;
      if (age > 730 * DAY_MS) olderThan2y++;
    }
  }

  return {
    topFolders: topN(folders, top, "path"),
    largeFolders: [...folders.values()].filter((c) => c >= LARGE_FOLDER_THRESHOLD).length,
    topDomains: topN(domains, top, "domain"),
    addedLast30d,
    olderThan2y,
  };
}
