import type { FlatBookmark } from "./tree";

export type DuplicateType = "exact" | "near" | "title";

export interface DuplicateGroup {
  normalizedUrl: string;
  bookmarks: FlatBookmark[];
  type: DuplicateType;
}

/** Host without "www." plus path without trailing slash: ignores protocol, query and fragment. */
function pageKey(url: string): string {
  try {
    const parsed = new URL(url);
    // Without a host (javascript:, data:, about:...) there is no page to compare
    if (!parsed.hostname) return url;
    const host = parsed.host.replace(/^www\./, "");
    return `${host}${parsed.pathname.replace(/\/+$/, "") || "/"}`;
  } catch {
    return url;
  }
}

/** Whether these bookmarks still form a group of the given type. */
function isGroup(type: DuplicateType, bookmarks: { url: string }[]): boolean {
  if (bookmarks.length < 2) return false;
  if (type === "exact") return true;
  // Near and title groups must not merely repeat an exact or near group
  const key = type === "near" ? (url: string) => url : pageKey;
  return new Set(bookmarks.map((b) => key(b.url))).size > 1;
}

function groupBy(bookmarks: FlatBookmark[], key: (b: FlatBookmark) => string): FlatBookmark[][] {
  const map = new Map<string, FlatBookmark[]>();
  for (const bookmark of bookmarks) {
    const k = key(bookmark);
    if (!k) continue;
    const existing = map.get(k);
    if (existing) {
      existing.push(bookmark);
    } else {
      map.set(k, [bookmark]);
    }
  }
  return [...map.values()];
}

export function findDuplicates(bookmarks: FlatBookmark[]): DuplicateGroup[] {
  const newestFirst = [...bookmarks].sort((a, b) => (b.dateAdded ?? 0) - (a.dateAdded ?? 0));

  const collect = (
    type: DuplicateType,
    key: (b: FlatBookmark) => string,
    label: (first: FlatBookmark) => string,
  ): DuplicateGroup[] =>
    groupBy(newestFirst, key)
      .filter((dupes) => isGroup(type, dupes))
      .map((dupes) => ({ normalizedUrl: label(dupes[0]!), bookmarks: dupes, type }));

  return [
    // Exact: the very same URL, character for character
    ...collect("exact", (b) => b.url, (b) => b.url),
    // Near: same page, but the URLs differ (protocol, "www.", trailing slash, query or fragment)
    ...collect("near", (b) => pageKey(b.url), (b) => pageKey(b.url)),
    // Title: same title on different pages
    ...collect("title", (b) => b.title.toLowerCase().trim(), (b) => b.title),
  ];
}

interface Group {
  type: DuplicateType;
  bookmarks: { id: string; url: string }[];
}

/**
 * IDs to delete so that each group keeps its newest bookmark. A bookmark can
 * belong to several groups, so each group keeps the newest one that earlier
 * groups have not already marked, never leaving a group empty.
 */
export function planDeletions(groups: Group[]): string[] {
  const doomed = new Set<string>();
  for (const group of groups) {
    for (const b of group.bookmarks.filter((b) => !doomed.has(b.id)).slice(1)) {
      doomed.add(b.id);
    }
  }
  return [...doomed];
}

/** Removes deleted bookmarks from the groups, dropping groups that no longer qualify. */
export function pruneGroups<G extends Group>(groups: G[], removed: Set<string>): G[] {
  return groups
    .map((g) => ({ ...g, bookmarks: g.bookmarks.filter((b) => !removed.has(b.id)) }))
    .filter((g) => isGroup(g.type, g.bookmarks));
}
