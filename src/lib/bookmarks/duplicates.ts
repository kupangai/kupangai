import type { FlatBookmark } from "./tree";

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "fbclid",
  "gclid",
  "gclsrc",
  "dclid",
  "ref",
  "ref_src",
  "ref_url",
  "source",
  "mc_cid",
  "mc_eid",
  "yclid",
  "msclkid",
  "_ga",
  "_gl",
  "igshid",
  "si",
]);

export function normalizeUrl(url: string): string {
  try {
    const parsed = new URL(url);

    let host = parsed.hostname.toLowerCase();
    if (host.startsWith("www.")) {
      host = host.slice(4);
    }

    let path = parsed.pathname.replace(/\/+$/, "") || "/";

    const params = new URLSearchParams(parsed.search);
    const filteredParams = new URLSearchParams();
    const sortedKeys = [...params.keys()].sort();
    for (const key of sortedKeys) {
      if (!TRACKING_PARAMS.has(key.toLowerCase())) {
        filteredParams.set(key, params.get(key)!);
      }
    }
    const search = filteredParams.toString();

    return `${host}${path}${search ? "?" + search : ""}`;
  } catch {
    return url.toLowerCase();
  }
}

export interface DuplicateGroup {
  normalizedUrl: string;
  bookmarks: FlatBookmark[];
  type: "exact" | "near" | "title";
}

export function findDuplicates(bookmarks: FlatBookmark[]): DuplicateGroup[] {
  const groups: DuplicateGroup[] = [];

  // Exact duplicates (same normalized URL)
  const urlMap = new Map<string, FlatBookmark[]>();
  for (const bookmark of bookmarks) {
    const normalized = normalizeUrl(bookmark.url);
    const existing = urlMap.get(normalized);
    if (existing) {
      existing.push(bookmark);
    } else {
      urlMap.set(normalized, [bookmark]);
    }
  }

  for (const [normalizedUrl, dupes] of urlMap) {
    if (dupes.length > 1) {
      groups.push({ normalizedUrl, bookmarks: dupes, type: "exact" });
    }
  }

  // Near duplicates (same domain + path, different query)
  const pathMap = new Map<string, FlatBookmark[]>();
  for (const bookmark of bookmarks) {
    try {
      const parsed = new URL(bookmark.url);
      let host = parsed.hostname.toLowerCase();
      if (host.startsWith("www.")) host = host.slice(4);
      const pathKey = `${host}${parsed.pathname.replace(/\/+$/, "") || "/"}`;
      const existing = pathMap.get(pathKey);
      if (existing) {
        existing.push(bookmark);
      } else {
        pathMap.set(pathKey, [bookmark]);
      }
    } catch {
      // skip invalid URLs
    }
  }

  const exactNormalized = new Set(
    groups.map((g) => g.normalizedUrl),
  );

  for (const [pathKey, dupes] of pathMap) {
    if (dupes.length > 1) {
      const normalized = normalizeUrl(dupes[0]!.url);
      if (!exactNormalized.has(normalized)) {
        groups.push({
          normalizedUrl: pathKey,
          bookmarks: dupes,
          type: "near",
        });
      }
    }
  }

  // Title duplicates (same title, different URLs)
  const titleMap = new Map<string, FlatBookmark[]>();
  for (const bookmark of bookmarks) {
    const titleKey = bookmark.title.toLowerCase().trim();
    if (!titleKey) continue;
    const existing = titleMap.get(titleKey);
    if (existing) {
      existing.push(bookmark);
    } else {
      titleMap.set(titleKey, [bookmark]);
    }
  }

  for (const [, dupes] of titleMap) {
    if (dupes.length > 1) {
      const urls = new Set(dupes.map((b) => normalizeUrl(b.url)));
      if (urls.size > 1) {
        groups.push({
          normalizedUrl: dupes[0]!.title,
          bookmarks: dupes,
          type: "title",
        });
      }
    }
  }

  for (const group of groups) {
    group.bookmarks.sort((a, b) => (b.dateAdded ?? 0) - (a.dateAdded ?? 0));
  }

  return groups;
}
