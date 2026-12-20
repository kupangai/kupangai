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

// --- Drill-down (Browse view) ---

export type BrowseFilter =
  | { kind: "older2y" }
  | { kind: "recent30" }
  | { kind: "auto7d" }
  | { kind: "folder"; path: string }
  | { kind: "domain"; domain: string };

export type BrowseSort = "oldest" | "newest" | "title";

/** The bookmarks behind an insight, using the same rules as computeInsights. */
/** IDs of bookmarks the auto-organizer moved in the last 7 days, from the action history. */
export function autoOrganizedIds(
  entries: { auto?: boolean; timestamp: number; bookmarkId: string }[],
  now: number = Date.now(),
): Set<string> {
  return new Set(
    entries.filter((e) => e.auto && now - e.timestamp <= 7 * DAY_MS).map((e) => e.bookmarkId),
  );
}

export function filterBookmarks(
  bookmarks: FlatBookmark[],
  filter: BrowseFilter,
  now: number = Date.now(),
  autoIds: Set<string> = new Set(),
): FlatBookmark[] {
  switch (filter.kind) {
    case "auto7d":
      return bookmarks.filter((b) => autoIds.has(b.id));
    case "older2y":
      return bookmarks.filter((b) => !!b.dateAdded && now - b.dateAdded > 730 * DAY_MS);
    case "recent30":
      return bookmarks.filter((b) => !!b.dateAdded && now - b.dateAdded <= 30 * DAY_MS);
    case "folder":
      return bookmarks.filter((b) => b.parentPath === filter.path);
    case "domain":
      return bookmarks.filter((b) => domainOf(b.url) === filter.domain);
  }
}

export function sortBookmarks(list: FlatBookmark[], sort: BrowseSort): FlatBookmark[] {
  const out = [...list];
  if (sort === "title") {
    out.sort((a, b) => a.title.localeCompare(b.title) || a.url.localeCompare(b.url));
  } else {
    // Bookmarks without a date always go last
    const key = (b: FlatBookmark) => b.dateAdded ?? (sort === "oldest" ? Infinity : -Infinity);
    out.sort((a, b) => (sort === "oldest" ? key(a) - key(b) : key(b) - key(a)));
  }
  return out;
}
