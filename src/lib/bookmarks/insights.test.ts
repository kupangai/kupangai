import { describe, it, expect } from "vitest";
import { autoOrganizedIds, computeInsights, domainOf, filterBookmarks, sortBookmarks, LARGE_FOLDER_THRESHOLD } from "./insights";
import type { FlatBookmark } from "./tree";

const DAY = 24 * 60 * 60 * 1000;
const NOW = 1_800_000_000_000;

function bm(i: number, over: Partial<FlatBookmark> = {}): FlatBookmark {
  return { id: String(i), title: `t${i}`, url: `https://example.com/${i}`, parentId: "1", parentPath: "Bar", dateAdded: NOW, ...over };
}

describe("domainOf", () => {
  it("strips www and ignores invalid urls", () => {
    expect(domainOf("https://www.github.com/a")).toBe("github.com");
    expect(domainOf("not a url")).toBeNull();
  });
});

describe("computeInsights", () => {
  it("ranks folders and domains, breaking ties alphabetically", () => {
    const list = [
      bm(1, { parentPath: "A", url: "https://b.com/1" }),
      bm(2, { parentPath: "A", url: "https://a.com/1" }),
      bm(3, { parentPath: "B", url: "https://a.com/2" }),
    ];
    const r = computeInsights(list, NOW);
    expect(r.topFolders).toEqual([{ path: "A", count: 2 }, { path: "B", count: 1 }]);
    expect(r.topDomains).toEqual([{ domain: "a.com", count: 2 }, { domain: "b.com", count: 1 }]);
  });

  it("limits to top N", () => {
    const list = Array.from({ length: 10 }, (_, i) => bm(i, { parentPath: `F${i}`, url: `https://d${i}.com` }));
    const r = computeInsights(list, NOW, 3);
    expect(r.topFolders).toHaveLength(3);
    expect(r.topDomains).toHaveLength(3);
  });

  it("counts large folders at the threshold", () => {
    const list = Array.from({ length: LARGE_FOLDER_THRESHOLD }, (_, i) => bm(i, { parentPath: "Big" }));
    list.push(bm(999, { parentPath: "Small" }));
    expect(computeInsights(list, NOW).largeFolders).toBe(1);
  });

  it("buckets by age and ignores bookmarks without a date", () => {
    const list = [
      bm(1, { dateAdded: NOW - 5 * DAY }),
      bm(2, { dateAdded: NOW - 31 * DAY }),
      bm(3, { dateAdded: NOW - 800 * DAY }),
      bm(4, { dateAdded: undefined }),
    ];
    const r = computeInsights(list, NOW);
    expect(r.addedLast30d).toBe(1);
    expect(r.olderThan2y).toBe(1);
  });
});

describe("filterBookmarks", () => {
  const list = [
    bm(1, { dateAdded: NOW - 5 * DAY, parentPath: "A", url: "https://www.x.com/1" }),
    bm(2, { dateAdded: NOW - 800 * DAY, parentPath: "B", url: "https://y.com/1" }),
    bm(3, { dateAdded: undefined, parentPath: "A", url: "https://y.com/2" }),
  ];
  const ids = (l: FlatBookmark[]) => l.map((b) => b.id);

  it("matches the same bookmarks that computeInsights counts", () => {
    const r = computeInsights(list, NOW);
    expect(filterBookmarks(list, { kind: "recent30" }, NOW)).toHaveLength(r.addedLast30d);
    expect(filterBookmarks(list, { kind: "older2y" }, NOW)).toHaveLength(r.olderThan2y);
  });

  it("filters by folder and domain", () => {
    expect(ids(filterBookmarks(list, { kind: "folder", path: "A" }, NOW))).toEqual(["1", "3"]);
    expect(ids(filterBookmarks(list, { kind: "domain", domain: "x.com" }, NOW))).toEqual(["1"]);
    expect(ids(filterBookmarks(list, { kind: "domain", domain: "y.com" }, NOW))).toEqual(["2", "3"]);
  });
});

describe("sortBookmarks", () => {
  const list = [
    bm(1, { title: "b", dateAdded: 200 }),
    bm(2, { title: "a", dateAdded: 100 }),
    bm(3, { title: "c", dateAdded: undefined }),
  ];
  const ids = (l: FlatBookmark[]) => l.map((b) => b.id);

  it("sorts without mutating and puts undated bookmarks last", () => {
    expect(ids(sortBookmarks(list, "oldest"))).toEqual(["2", "1", "3"]);
    expect(ids(sortBookmarks(list, "newest"))).toEqual(["1", "2", "3"]);
    expect(ids(sortBookmarks(list, "title"))).toEqual(["2", "1", "3"]);
    expect(ids(list)).toEqual(["1", "2", "3"]);
  });
});

describe("auto-organized bookmarks", () => {
  const entries = [
    { auto: true, timestamp: NOW - 2 * DAY, bookmarkId: "1" },
    { auto: true, timestamp: NOW - 2 * DAY, bookmarkId: "1" },
    { auto: true, timestamp: NOW - 9 * DAY, bookmarkId: "2" },
    { auto: false, timestamp: NOW - 1 * DAY, bookmarkId: "3" },
    { timestamp: NOW - 1 * DAY, bookmarkId: "4" },
  ];

  it("keeps unique ids of auto moves from the last 7 days", () => {
    expect([...autoOrganizedIds(entries, NOW)]).toEqual(["1"]);
  });

  it("filters existing bookmarks by those ids", () => {
    const list = [bm(1), bm(2), bm(3)];
    const ids = autoOrganizedIds(entries, NOW);
    expect(filterBookmarks(list, { kind: "auto7d" }, NOW, ids).map((b) => b.id)).toEqual(["1"]);
  });
});
