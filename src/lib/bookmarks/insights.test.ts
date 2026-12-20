import { describe, it, expect } from "vitest";
import { computeInsights, domainOf, LARGE_FOLDER_THRESHOLD } from "./insights";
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
